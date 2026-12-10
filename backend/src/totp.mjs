import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes) {
  let bits = 0, value = 0, out = '';
  for (const byte of bytes) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
export function fromBase32(text) {
  let bits = 0, value = 0; const out = [];
  for (const ch of String(text).replace(/=+$/, '').toUpperCase()) {
    const index = ALPHABET.indexOf(ch); if (index < 0) throw new Error('Invalid base32.');
    value = (value << 5) | index; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
export const newSecret = () => base32(randomBytes(20));
/** RFC 6238 (HMAC-SHA1, 30-second steps, 6 digits). */
export function totpAt(secretBase32, step) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', fromBase32(secretBase32)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const code = ((hmac[offset] & 127) << 24 | hmac[offset + 1] << 16 | hmac[offset + 2] << 8 | hmac[offset + 3]) % 1_000_000;
  return String(code).padStart(6, '0');
}
export const stepOf = (ms = Date.now()) => Math.floor(ms / 30_000);
/** Returns the matching step (within one step either side) or null. */
export function verifyTotp(secretBase32, code, nowMs = Date.now()) {
  if (!/^\d{6}$/.test(String(code))) return null;
  for (const delta of [0, -1, 1]) { const step = stepOf(nowMs) + delta; if (totpAt(secretBase32, step) === String(code)) return step; }
  return null;
}
export const otpauthUri = (secret, account) => `otpauth://totp/Walk%20Admin:${encodeURIComponent(account)}?secret=${secret}&issuer=Walk%20Admin&digits=6&period=30`;

/** Authenticated encryption of the TOTP secret at rest, with a host-held key (never stored in the database). */
export function seal(plain, key) {
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${enc.toString('hex')}`;
}
export function unseal(sealed, key) {
  const [iv, tag, enc] = String(sealed).split(':').map(part => Buffer.from(part, 'hex'));
  const decipher = createDecipheriv('aes-256-gcm', key, iv); decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}
