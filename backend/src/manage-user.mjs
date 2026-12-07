import { resolve } from 'node:path';

import { openDatabase } from './database.mjs';

const [emailValue, role] = process.argv.slice(2);
const email = String(emailValue ?? '').trim().toLowerCase();
if (!email || !['user', 'sponsor', 'admin'].includes(role)) {
  console.error('Usage: node backend/src/manage-user.mjs <email> <user|sponsor|admin>');
  process.exit(2);
}
const database = openDatabase(process.env.WALK_DATABASE_PATH ?? resolve('backend', 'data', 'walk.sqlite'));
const result = database.prepare('UPDATE users SET role=? WHERE email=?').run(role, email);
if (result.changes !== 1) {
  console.error('No matching user. Register the account first.');
  process.exit(1);
}
console.log(`Updated ${email} to role ${role}.`);
