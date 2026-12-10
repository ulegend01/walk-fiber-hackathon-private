// Host-only: make an EXISTING Walk account the first super administrator and print its authenticator secret ONCE, to this terminal only.
// Step 1 (shows the account, changes nothing):  node backend/src/admin-bootstrap.mjs <handle-or-email>
// Step 2 (after you checked the account ID):    node backend/src/admin-bootstrap.mjs <handle-or-email> --confirm-id <account id>
// Refuses until that account changed its password in the Walk app. Not reachable over HTTP.
import { resolve } from 'node:path';

import { AdminService } from './admin.mjs';
import { loadAdminKey } from './admin-key.mjs';
import { openDatabase } from './database.mjs';
import { WalkService } from './walk-service.mjs';

const who = process.argv[2];
const confirmIndex = process.argv.indexOf('--confirm-id');
const confirmId = confirmIndex > 0 ? process.argv[confirmIndex + 1] : null;
if (!who) { console.error('Usage: node backend/src/admin-bootstrap.mjs <handle-or-email> [--confirm-id <account id>]'); process.exit(2); }
const database = openDatabase(process.env.WALK_DATABASE_PATH ?? resolve('backend', 'data', 'walk.sqlite'));
const row = database.prepare('SELECT id,handle,display_name,email FROM users WHERE lower(handle)=? OR lower(email)=?').get(who.toLowerCase(), who.toLowerCase());
if (!row) { console.error('No account matches that handle or email.'); process.exit(1); }
const masked = `${row.email.slice(0, 1)}***@${row.email.split('@')[1]}`;
console.log(`Account: @${row.handle} (${row.display_name}), email ${masked}\nAccount ID: ${row.id}`);
if (confirmId !== row.id) { console.log('\nNothing changed. If this is your account, run again adding:\n  --confirm-id ' + row.id); process.exit(0); }
const service = new WalkService({ database, fiber: null, attestation: null, rewardNetwork: 'disabled', walletEnabled: false });
let result;
try { result = new AdminService({ service, adminKey: loadAdminKey() }).bootstrapSuperAdmin(row.email, 'host-bootstrap', { requirePasswordChange: process.env.WALK_ALLOW_UNCHANGED_PASSWORD !== 'yes' }); }
catch (error) { console.error(`\nNot done: ${error.message}`); process.exit(1); }
console.log(`\nSuper administrator created for @${result.handle}.`);
console.log('Add this to an authenticator app now (Google Authenticator, Microsoft Authenticator, Authy...). It is shown once and stored only encrypted:');
console.log(`  secret : ${result.secret}`);
console.log(`  otpauth: ${result.otpauth}`);
console.log('\nThen open http://127.0.0.1:8787/admin on this laptop and sign in with your Walk email, Walk password and the 6-digit code.');
