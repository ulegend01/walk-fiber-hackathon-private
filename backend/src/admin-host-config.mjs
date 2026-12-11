// Host-only configuration commands for the owner, recorded in the administrative activity log as "host".
// They exist so a planned, owner-approved configuration can be applied (and audited) without the owner's authenticator session.
//   node backend/src/admin-host-config.mjs show
//   node backend/src/admin-host-config.mjs faucet --budget 200 --per-request 50 --daily 50 --lifetime 0 --reserve 100 --reason "..."
//   node backend/src/admin-host-config.mjs policy --wallet everyone --campaigns wallet_users --rewards wallet_users --reason "..."
import { resolve } from 'node:path';

import { openDatabase } from './database.mjs';
import { id } from './security.mjs';

const CKB = 100_000_000n; const [command, ...rest] = process.argv.slice(2);
const opt = Object.fromEntries(rest.reduce((pairs, v, i, all) => (v.startsWith('--') ? [...pairs, [v.slice(2), all[i + 1]]] : pairs), []));
const db = openDatabase(process.env.WALK_DATABASE_PATH ?? resolve('backend', 'data', 'walk.sqlite'));
const toShannons = v => { if (!/^\d+(\.\d{1,8})?$/.test(String(v))) throw new Error(`Not an amount in CKB: ${v}`); const [w, f = ''] = String(v).split('.'); return String(BigInt(w) * CKB + BigInt(f.padEnd(8, '0'))); };
const ckb = s => `${BigInt(s) / CKB}${BigInt(s) % CKB ? `.${(BigInt(s) % CKB).toString().padStart(8, '0').replace(/0+$/, '')}` : ''} CKB`;
const audit = (action, target, before, after, reason) => db.prepare('INSERT INTO admin_audit (id,actor_id,action,target_type,target_id,outcome,reason,before_json,after_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)').run(id('aud'), 'host-cli', action, target, '1', 'success', reason, JSON.stringify(before), JSON.stringify(after), new Date().toISOString());
const reason = () => { if (!opt.reason || opt.reason.length < 5) throw new Error('Give --reason "…" (at least 5 characters).'); return opt.reason; };
const faucet = () => db.prepare('SELECT * FROM faucet_config WHERE id=1').get();

if (command === 'show') {
  const f = faucet(); console.log(`Faucet: enabled=${f.enabled} paused=${f.paused} budget=${ckb(f.global_budget_shannons)} per-request=${ckb(f.per_request_max_shannons)} daily=${ckb(f.per_user_daily_max_shannons)} lifetime=${f.per_user_total_max_shannons === '0' ? 'no limit' : ckb(f.per_user_total_max_shannons)} reserve=${ckb(f.min_reserve_shannons)} cooldown=${f.cooldown_seconds}s`);
  console.log('Policy:', JSON.stringify(Object.fromEntries(db.prepare('SELECT key,value_json FROM platform_settings').all().map(r => [r.key, JSON.parse(r.value_json)]))) || '{}');
} else if (command === 'faucet') {
  const before = faucet(); const r = reason(); const pick = (k, col) => (opt[k] === undefined ? before[col] : toShannons(opt[k]));
  if (opt.enabled !== undefined) db.prepare('UPDATE faucet_config SET enabled=? WHERE id=1').run(opt.enabled === 'true' ? 1 : 0);
  if (opt.paused !== undefined) db.prepare('UPDATE faucet_config SET paused=? WHERE id=1').run(opt.paused === 'true' ? 1 : 0);
  db.prepare('UPDATE faucet_config SET global_budget_shannons=?,per_request_max_shannons=?,per_user_daily_max_shannons=?,per_user_total_max_shannons=?,min_reserve_shannons=?,updated_at=?,updated_by=? WHERE id=1')
    .run(pick('budget', 'global_budget_shannons'), pick('per-request', 'per_request_max_shannons'), pick('daily', 'per_user_daily_max_shannons'), pick('lifetime', 'per_user_total_max_shannons'), pick('reserve', 'min_reserve_shannons'), new Date().toISOString(), 'host-cli');
  audit('faucet_config_changed', 'faucet', before, faucet(), r); console.log('Faucet configuration updated and recorded.'); 
} else if (command === 'policy') {
  const r = reason(); const set = db.prepare('INSERT INTO platform_settings (key,value_json,updated_by,updated_at) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_by=excluded.updated_by,updated_at=excluded.updated_at');
  const choices = { wallet: ['walletAccess', ['approved', 'everyone']], campaigns: ['campaignAccess', ['approved', 'wallet_users', 'funded_wallets']], rewards: ['rewardParticipation', ['approved', 'wallet_users', 'everyone']] };
  const before = Object.fromEntries(db.prepare('SELECT key,value_json FROM platform_settings').all().map(x => [x.key, JSON.parse(x.value_json)])); const after = { ...before };
  for (const [flag, [key, allowed]] of Object.entries(choices)) if (opt[flag] !== undefined) { if (!allowed.includes(opt[flag])) throw new Error(`--${flag} must be one of ${allowed.join(', ')}`); set.run(key, JSON.stringify(opt[flag]), 'host-cli', new Date().toISOString()); after[key] = opt[flag]; }
  if (opt['ticket'] !== undefined) { set.run('faucetRequireTicket', JSON.stringify(opt.ticket === 'true'), 'host-cli', new Date().toISOString()); after.faucetRequireTicket = opt.ticket === 'true'; }
  audit('default_policy_changed', 'platform', before, after, r); console.log('Default access policy updated and recorded.');
} else { console.error('Usage: show | faucet --budget N --per-request N --daily N --lifetime N --reserve N --reason "…" | policy --wallet … --campaigns … --rewards … [--ticket true|false] --reason "…"'); process.exit(1); }
