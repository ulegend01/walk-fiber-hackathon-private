import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import worker from './_worker.js';

const dist = resolve(import.meta.dirname, 'dist');
const adjacent = resolve(import.meta.dirname, '../../backend/public/site');
const source = adjacent;
for (const page of ['index.html', 'organize.html', 'sponsors.html', 'space.html', 'install.html', 'site.css', 'legacy.css', 'site.js']) {
  assert.deepEqual(readFileSync(join(dist, page)), readFileSync(join(source, page)), `${page} differs from approved source`);
}
for (const dir of ['fonts', 'img']) for (const file of readdirSync(join(dist, dir))) {
  assert.deepEqual(readFileSync(join(dist, dir, file)), readFileSync(join(source, dir, file)));
}
const env = { ASSETS: { fetch: request => new Response('asset', { status: new URL(request.url).pathname === '/' ? 200 : 404 }) } };
const req = (path, options) => new Request('https://walk.example' + path, options);
for (const path of ['/go/drive', '/download/android']) {
  const response = await worker.fetch(req(path), env);
  assert.equal(response.status, 302); assert.match(response.headers.get('location'), /1lzCo9wXKj-QVzCrfwFg6o3P4428fd3pk/);
}
let calls = [];
globalThis.fetch = async (url, options) => { calls.push([url, options]); return Response.json({ ok: true }); };
assert.equal((await worker.fetch(req('/v1/me', { headers: { authorization: 'Bearer test' } }), env)).status, 200);
assert.equal(calls.at(-1)[1].headers.get('authorization'), 'Bearer test');
assert.equal(calls.at(-1)[0], 'https://pc.taildc88c4.ts.net/v1/me');
for (const path of ['/v1/admin', '/v1/wallet', '/v1/../admin', '/c/not-a-valid-id']) {
  const r = await worker.fetch(req(path), env); assert.notEqual(r.status, 200);
}
assert.equal((await worker.fetch(req('/v1/auth/login', { method: 'POST', body: 'x' }), env)).status, 415);
assert.equal((await worker.fetch(req('/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(65537) }), env)).status, 413);
globalThis.fetch = async () => { throw Error('offline'); };
const down = await worker.fetch(req('/v1/public/campaigns'), env);
assert.equal(down.status, 503); assert.equal(down.headers.get('cache-control'), 'no-store');
assert.equal((await worker.fetch(req('/c/chl_abcdefgh'), env)).status, 503);
assert.equal(await (await worker.fetch(req('/'), env)).text(), 'asset');
console.log('Approved assets, download routing, access controls, body limits and outage tests passed.');
