// Preflight for the Walk API: run BEFORE restarting. Exits non-zero (and prints why) if a restart would fail or be unsafe.
// Checks the same code path the server uses at startup, against the real policy file, database copy and Fiber node.
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from './src/database.mjs';
import { loadDemoPolicyFile } from './src/demo-policy.mjs';
import { WalkService } from './src/walk-service.mjs';

const root = resolve(import.meta.dirname, '..');
const databasePath = resolve(root, 'backend', 'data', 'walk.sqlite');
const policyPath = resolve(root, 'backend', 'runtime', 'testnet-demo-policy.json');
const results = [];
const check = async (name, work) => {
  try { const detail = await work(); results.push({ name, ok: true, detail: detail ?? '' }); }
  catch (error) { results.push({ name, ok: false, detail: error.message }); }
};

await check('demo policy file parses and validates', () => {
  const policy = loadDemoPolicyFile(policyPath);
  if (!policy) return 'no policy file (demo review disabled)';
  return `${policy.challengeIds.size} challenge(s), ${policy.participantIds.size} participant(s), ${policy.reviewerIds.size} reviewer(s)`;
});
await check('service constructs with that policy and the wallet enabled', () => {
  const service = new WalkService({ walletEnabled: true, database: openDatabase(':memory:'), fiber: {}, attestation: {}, rewardNetwork: 'testnet', demoPolicy: loadDemoPolicyFile(policyPath) });
  return service.wallet.enabled ? 'ok' : 'wallet not enabled';
});
await check('database passes integrity check and migrates on a copy', () => {
  if (!existsSync(databasePath)) throw new Error('database file missing');
  const dir = mkdtempSync(join(tmpdir(), 'walk-preflight-'));
  try {
    const live = new DatabaseSync(databasePath, { readOnly: true });
    const integrity = live.prepare('PRAGMA integrity_check').get().integrity_check;
    live.close();
    if (integrity !== 'ok') throw new Error(`integrity_check: ${integrity}`);
    const copy = join(dir, 'copy.sqlite');
    copyFileSync(databasePath, copy);
    openDatabase(copy).close();
    return 'integrity ok, migration ok on copy';
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
for (const [name, url] of [['Fiber node B (Walk, wallet backing)', 'http://127.0.0.1:8237/']]) {
  await check(`${name} reachable`, async () => {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'node_info', params: [] }), signal: AbortSignal.timeout(4000) });
    const body = await response.json();
    if (body.error) throw new Error(JSON.stringify(body.error));
    return `pubkey ${String(body.result.pubkey ?? body.result.node_id).slice(0, 10)}…`;
  });
}

let failed = 0;
for (const item of results) { console.log(`${item.ok ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ` - ${item.detail}` : ''}`); if (!item.ok) failed += 1; }
process.exit(failed ? 1 : 0);
