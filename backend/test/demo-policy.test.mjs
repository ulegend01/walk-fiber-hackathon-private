import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parseDemoPolicy, watchDemoPolicy } from '../src/demo-policy.mjs';

const c1 = 'chl_00000001-aaaa-bbbb';
const c2 = 'chl_00000002-aaaa-bbbb';
const walker = 'usr_11111111-aaaa-bbbb';
const sponsor = 'usr_22222222-aaaa-bbbb';
const policy = (extra = {}) => ({ mode: 'human-review-v1', challengeIds: [c1], participantIds: [walker], reviewerIds: [sponsor], ...extra });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('DEMO POLICY: explicit, validated, supports several campaigns, keeps participants and reviewers apart', () => {
  assert.equal(parseDemoPolicy(policy({ challengeIds: [c1, c2] })).challengeIds.size, 2);
  assert.throws(() => parseDemoPolicy(policy({ mode: 'open' })), /mode/);
  assert.throws(() => parseDemoPolicy(policy({ challengeIds: [] })), /challenge ids/);
  assert.throws(() => parseDemoPolicy(policy({ challengeIds: ['*'] })), /challenge ids/);
  assert.throws(() => parseDemoPolicy(policy({ participantIds: [sponsor] })), /different accounts/);
  assert.throws(() => parseDemoPolicy(policy({ challengeIds: [c1, c1] })), /challenge ids/);
});

test('DEMO POLICY: edits apply without a restart, and an invalid edit keeps the previous policy', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'walk-policy-'));
  const file = join(dir, 'policy.json');
  writeFileSync(file, JSON.stringify(policy()));
  const service = { demoPolicy: parseDemoPolicy(policy()) };
  const quiet = { warn() {}, error() {} };
  const stop = watchDemoPolicy(file, service, quiet, 30);
  try {
    await wait(120);
    writeFileSync(file, JSON.stringify(policy({ challengeIds: [c1, c2] })));
    await wait(300);
    assert.equal(service.demoPolicy.challengeIds.has(c2), true, 'second campaign enabled without a restart');
    writeFileSync(file, JSON.stringify(policy({ challengeIds: ['everything'] })));
    await wait(300);
    assert.equal(service.demoPolicy.challengeIds.has(c2), true, 'invalid edit rejected, previous policy kept');
  } finally { stop(); rmSync(dir, { recursive: true, force: true }); }
});
