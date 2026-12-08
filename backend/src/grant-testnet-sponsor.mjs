import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

import { openDatabase } from './database.mjs';
import { grantTestnetSponsor } from './sponsor-provisioning.mjs';

if (!stdin.isTTY || !stdout.isTTY) throw new Error('Run this command in an interactive local terminal.');
if (process.env.WALK_REWARD_NETWORK !== 'testnet') throw new Error('Sponsor provisioning is restricted to the configured CKB testnet service.');
const fiberRpc = new URL(process.env.WALK_FIBER_RPC_URL ?? 'http://127.0.0.1:8237/');
if (!['127.0.0.1', 'localhost', '::1'].includes(fiberRpc.hostname)) throw new Error('Fiber RPC must remain loopback-only.');

const databasePath = resolve(process.env.WALK_DATABASE_PATH ?? resolve('backend', 'data', 'walk.sqlite'));
if (!existsSync(databasePath)) throw new Error('The persistent Walk database was not found; no database was created.');

const prompt = createInterface({ input: stdin, output: stdout });
const database = openDatabase(databasePath);
try {
  stdout.write('This local action grants one existing Walk account sponsor access for CKB testnet only.\n');
  stdout.write('The account must already be registered in Walk. No password is requested.\n');
  const email = (await prompt.question('Registered account email: ')).trim().toLowerCase();
  const confirmation = await prompt.question('Type GRANT ONE TESTNET SPONSOR to continue: ');
  if (confirmation !== 'GRANT ONE TESTNET SPONSOR') throw new Error('Confirmation did not match; no change was made.');
  grantTestnetSponsor(database, email);
  stdout.write('Granted testnet-only sponsor access. The grant is audited and capped at 1 CKB total.\n');
} finally {
  prompt.close();
  database.close();
}
