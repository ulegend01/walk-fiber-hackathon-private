// Host-only: replaces a super administrator's authenticator secret and ends their admin sessions. The new secret is printed to THIS terminal only.
// Usage: node backend/src/admin-reset-authenticator.mjs <handle>
import { resolve } from 'node:path';

import { newSecret, otpauthUri, seal } from './totp.mjs';
import { loadAdminKey } from './admin-key.mjs';
import { openDatabase } from './database.mjs';

const handle = String(process.argv[2] ?? '').toLowerCase();
const db = openDatabase(process.env.WALK_DATABASE_PATH ?? resolve('backend', 'data', 'walk.sqlite'));
const user = db.prepare("SELECT u.id,u.handle FROM users u JOIN user_roles r ON r.user_id=u.id AND r.role IN ('super_admin','admin') AND r.revoked_at IS NULL WHERE lower(u.handle)=?").get(handle);
if (!user) { console.error('No administrator with that handle.'); process.exit(1); }
const secret = newSecret(); const now = new Date().toISOString();
db.prepare('INSERT OR REPLACE INTO admin_credentials (user_id,totp_secret_enc,totp_confirmed,last_totp_step,created_at) VALUES (?,?,0,0,?)').run(user.id, seal(secret, loadAdminKey()), now);
db.prepare('DELETE FROM admin_sessions WHERE user_id=?').run(user.id);
db.prepare('INSERT INTO admin_audit (id,actor_id,action,target_type,target_id,outcome,reason,created_at) VALUES (?,?,?,?,?,?,?,?)').run(`aud_${Date.now()}`, 'host-reset', 'authenticator_reset', 'user', user.id, 'success', 'host-only reset', now);
console.log(`New authenticator secret for @${user.handle} (the old one no longer works):\n  secret : ${secret}\n  otpauth: ${otpauthUri(secret, user.handle)}`);
