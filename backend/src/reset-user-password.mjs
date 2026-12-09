// Host-only: sets a new password for an account and revokes all of its sessions.
// The new password is read from the WALK_NEW_PASSWORD environment variable so it never appears in
// shell history, process arguments or output. Usage:
//   $env:WALK_NEW_PASSWORD='...'; node backend/src/reset-user-password.mjs --email you@example.com
import { openDatabase } from './database.mjs';
import { hashPassword, id } from './security.mjs';

const emailIndex = process.argv.indexOf('--email');
const email = emailIndex > 0 ? String(process.argv[emailIndex + 1] ?? '').trim().toLowerCase() : '';
const password = process.env.WALK_NEW_PASSWORD ?? '';
if (!email) { console.error('Provide --email <address>.'); process.exit(2); }
if (password.length < 10) { console.error('Set WALK_NEW_PASSWORD (10-128 characters) in the environment first.'); process.exit(2); }

const db = openDatabase(process.env.WALK_DB_PATH ?? 'backend/data/walk.sqlite');
const user = db.prepare('SELECT id FROM users WHERE email=?').get(email);
if (!user) { console.error('No account with that email.'); process.exit(1); }
db.exec('BEGIN IMMEDIATE');
try {
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(password), user.id);
  const revoked = db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id).changes;
  db.prepare('INSERT INTO audit_events (id,actor_id,action,entity_type,entity_id,detail_json,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(id('evt'), user.id, 'account.password_reset_by_host', 'user', user.id, JSON.stringify({ sessionsRevoked: revoked }), new Date().toISOString());
  db.exec('COMMIT');
  console.log(`Password updated and ${revoked} session(s) revoked. Nothing secret was printed.`);
} catch (error) { db.exec('ROLLBACK'); throw error; }
