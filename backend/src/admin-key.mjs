import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/** Host-held secrets live outside the database and outside git (backend/runtime is ignored). */
function loadOrCreate(file, envName) {
  const fromEnv = process.env[envName];
  if (fromEnv) { if (!/^[0-9a-f]{64}$/i.test(fromEnv)) throw new Error(`${envName} must be 64 hex characters.`); return Buffer.from(fromEnv, 'hex'); }
  const path = resolve('backend', 'runtime', file);
  if (existsSync(path)) return Buffer.from(readFileSync(path, 'utf8').trim(), 'hex');
  mkdirSync(dirname(path), { recursive: true });
  const key = randomBytes(32); writeFileSync(path, key.toString('hex'), { mode: 0o600 });
  return key;
}
export const loadAdminKey = () => loadOrCreate('admin.key', 'WALK_ADMIN_KEY');
export const loadPlatformSecret = () => loadOrCreate('platform.key', 'WALK_PLATFORM_SECRET').toString('hex');
