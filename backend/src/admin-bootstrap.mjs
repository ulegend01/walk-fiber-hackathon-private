// Host-only: make an EXISTING Walk account the first super administrator and print its authenticator secret once.
// Usage: node backend/src/admin-bootstrap.mjs <email>      (stop nothing; it only writes role rows. Not reachable over HTTP.)
import { resolve } from 'node:path';

import { AdminService } from './admin.mjs';
import { loadAdminKey } from './admin-key.mjs';
import { openDatabase } from './database.mjs';
import { WalkService } from './walk-service.mjs';

const email = process.argv[2];
if (!email) { console.error('Usage: node backend/src/admin-bootstrap.mjs <email>'); process.exit(2); }
const database = openDatabase(process.env.WALK_DATABASE_PATH ?? resolve('backend', 'data', 'walk.sqlite'));
const service = new WalkService({ database, fiber: null, attestation: null, rewardNetwork: 'disabled', walletEnabled: false });
const result = new AdminService({ service, adminKey: loadAdminKey() }).bootstrapSuperAdmin(email, 'host-bootstrap', { requirePasswordChange: process.env.WALK_ALLOW_UNCHANGED_PASSWORD !== 'yes' });
console.log(`Super administrator created for @${result.handle}.`);
console.log('Add this to an authenticator app now. It is shown once and stored only in encrypted form:');
console.log(`  secret : ${result.secret}`);
console.log(`  otpauth: ${result.otpauth}`);
console.log('Then sign in at /admin with your Walk email, password and the 6-digit code.');
