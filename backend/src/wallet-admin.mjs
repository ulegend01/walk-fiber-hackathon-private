import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

import { openDatabase } from './database.mjs';
import { FiberClient } from './fiber-client.mjs';
import { raiseSponsorCapForRewardSprint } from './sponsor-provisioning.mjs';
import { WalkService } from './walk-service.mjs';

/**
 * Operator-only financial administration. There is no HTTP route for any of this.
 *   allow <email> | revoke <email> | report | prepare-return <claimId> | raise-cap-reward-sprint <email>
 * Nothing here sends a payment. `prepare-return` only creates a Fiber invoice that someone else must pay.
 */
if (!stdin.isTTY || !stdout.isTTY) throw new Error('Run this command in an interactive local terminal.');
const [command, argument] = process.argv.slice(2);
const databasePath = resolve(process.env.WALK_DATABASE_PATH ?? resolve('backend', 'data', 'walk.sqlite'));
if (!existsSync(databasePath)) throw new Error('The persistent Walk database was not found; no database was created.');
const fiber = new FiberClient({ rpcUrl: process.env.WALK_FIBER_RPC_URL ?? 'http://127.0.0.1:8237/' });
const database = openDatabase(databasePath);
const service = new WalkService({ walletEnabled: true, database, fiber, attestation: null, rewardNetwork: 'testnet' });
const prompt = createInterface({ input: stdin, output: stdout });
const confirm = async phrase => { if ((await prompt.question(`Type ${phrase} to continue: `)) !== phrase) throw new Error('Confirmation did not match; nothing changed.'); };
const account = email => { const row = database.prepare('SELECT id,handle FROM users WHERE email=?').get(String(email ?? '').trim().toLowerCase()); if (!row) throw new Error('No such account.'); return row; };
try {
  if (command === 'allow') { const row = account(argument); await confirm(`ALLOW WALLET FOR ${row.handle}`); service.wallet.grantAccess(row.id, 'operator-cli', 'demo account'); stdout.write('Allowed.\n'); }
  else if (command === 'revoke') { const row = account(argument); await confirm(`REVOKE WALLET FOR ${row.handle}`); service.wallet.revokeAccess(row.id, 'operator-cli'); stdout.write('Revoked.\n'); }
  else if (command === 'report') stdout.write(`${JSON.stringify(await service.wallet.reconcile(), null, 2)}\n`);
  else if (command === 'prepare-return') { await confirm('PREPARE RETURN INVOICE'); stdout.write(`${JSON.stringify(await service.wallet.prepareReturnOfPaidReward(argument, 'operator-cli'), null, 2)}\n`); }
  else if (command === 'raise-cap-reward-sprint') { await confirm('RAISE CAP TO 2 CKB FOR REWARD SPRINT'); stdout.write(`${JSON.stringify(raiseSponsorCapForRewardSprint(database, argument))}\n`); }
  else stdout.write('Commands: allow <email> | revoke <email> | report | prepare-return <claimId> | raise-cap-reward-sprint <email>\n');
} finally { prompt.close(); database.close(); }
