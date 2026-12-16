import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const base = 'https://walk-fitness.pages.dev';
const get = (path, options = {}) => fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(25000), ...options });
for (const [path, file] of [['/', 'index.html'], ['/organize', 'organize.html'], ['/sponsors', 'sponsors.html'], ['/space', 'space.html'], ['/install', 'install.html'], ['/site.css', 'site.css'], ['/site.js', 'site.js']]) {
  const r = await get(path); assert.equal(r.status, 200, path);
  const normalize = text => text.replace(/\r\n/g, '\n');
  assert.equal(normalize(await r.text()), normalize(readFileSync(new URL('./dist/' + file, import.meta.url), 'utf8')), path + ' differs from approved asset');
}
for (const path of ['/go/drive', '/download/android']) {
  const r = await get(path); assert.equal(r.status, 302); assert.match(r.headers.get('location'), /1lzCo9wXKj-QVzCrfwFg6o3P4428fd3pk/);
}
const health = await get('/health'); assert.equal(health.status, 200);
const campaigns = await get('/v1/public/campaigns'); assert.equal(campaigns.status, 200);
assert.match(campaigns.headers.get('cache-control'), /no-store/);
const list = (await campaigns.json()).campaigns;
if (list.length) assert.equal((await get('/c/' + list[0].id)).status, 200);
const me = await get('/v1/me', { headers: { origin: 'https://untrusted.example' } });
assert.equal(me.status, 401); assert.equal(me.headers.get('access-control-allow-origin'), null);
for (const path of ['/admin', '/v1/admin', '/_worker.js', '/_routes.json']) assert.equal((await get(path)).status, 404, path);
console.log('Public assets match approved source; redirects, health, campaigns, challenge, authentication boundary, CORS, cache and private paths verified.');
