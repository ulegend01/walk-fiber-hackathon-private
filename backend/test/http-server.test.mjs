import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { createHttpServer } from '../src/http-server.mjs';
import { openDatabase } from '../src/database.mjs';
import { grantTestnetSponsor } from '../src/sponsor-provisioning.mjs';
import { WalkService } from '../src/walk-service.mjs';

class FiberForRoutes {
  async createFundingInvoice({ amountShannons }) { return { invoice_address: 'route-funding-invoice', invoice: { currency: 'Fibt', amount: `0x${BigInt(amountShannons).toString(16)}`, data: { payment_hash: `0x${'d'.repeat(64)}` } } }; }
  async getInvoice() { return { status: 'Paid' }; }
}
class AttestationForRoutes { async verify() { throw new Error('No activity should be accepted in this route check.'); } }

test('public preview serves the real product onboarding script under a same-origin policy', async t => {
  const publicHtml = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const publicScript = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const server = createHttpServer({
    service: { authenticate() { return { id: 'preview-test-user' }; } },
    publicHtml, publicScript, androidApkPath: resolve('artifacts', 'missing-walk-test.apk'),
  });
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Go further,<br>together/);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  const script = await fetch(`${base}/assets/walk-web.js`);
  assert.equal((await fetch(`${base}/app.js`)).status, 200);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /javascript/);
  assert.match(await script.text(), /\/v1\/auth\/register/);
  assert.equal((await fetch(`${base}/download/android`)).status, 404);
});

test('authenticated HTTP routes keep private groups private and expose safe challenge details', async t => {
  const database = openDatabase(':memory:');
  const service = new WalkService({ database, fiber: new FiberForRoutes(), attestation: new AttestationForRoutes(), rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => new Date('2026-12-07T12:00:00.000Z') });
  const server = createHttpServer({ service });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); database.close(); });
  const address = server.address();
  const base = `http://127.0.0.1:${address.port}`;

  async function request(path, token, body, method = 'GET') {
    const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, value: await response.json().catch(() => null) };
  }
  const sponsorResponse = await request('/v1/auth/register', null, { email: 'sponsor@walk.test', password: 'route-test-password', displayName: 'Sponsor', handle: 'sponsor_http', role: 'admin' }, 'POST');
  const walkerResponse = await request('/v1/auth/register', null, { email: 'walker@walk.test', password: 'route-test-password', displayName: 'Walker', handle: 'walker_http', role: 'sponsor' }, 'POST');
  const sponsorToken = sponsorResponse.value.token; const walkerToken = walkerResponse.value.token;
  assert.equal(sponsorResponse.value.user.role, 'user');
  assert.equal(walkerResponse.value.user.role, 'user');
  grantTestnetSponsor(database, 'sponsor@walk.test');

  const privateGroup = await request('/v1/communities', sponsorToken, { name: 'Private HTTP Circle' }, 'POST');
  const privateDiscovery = await request('/v1/community-discovery', walkerToken);
  assert.equal(privateDiscovery.value.communities.length, 0);
  assert.equal((await request(`/v1/communities/${privateGroup.value.id}`, walkerToken)).status, 404);

  const publicGroup = await request('/v1/communities', sponsorToken, { name: 'Public HTTP Circle', visibility: 'public' }, 'POST');
  assert.equal((await request('/v1/community-discovery', walkerToken)).value.communities.length, 1);
  assert.equal((await request(`/v1/communities/${publicGroup.value.id}/members`, walkerToken)).status, 403);
  const joined = await request(`/v1/communities/${publicGroup.value.id}/join`, walkerToken, {}, 'POST');
  assert.equal(joined.status, 200);
  assert.equal((await request(`/v1/communities/${publicGroup.value.id}/members`, walkerToken)).value.members.length, 2);

  const challenge = await request('/v1/sponsor/challenges', sponsorToken, {
    title: 'HTTP challenge', description: 'Route integration', targetSteps: 10000,
    startsOn: '2026-12-07', endsOn: '2026-12-14', rewardPerUser: '100000000', budgetShannons: '100000000',
  }, 'POST');
  assert.equal(challenge.status, 201);
  const confirmed = await request(`/v1/challenges/${challenge.value.id}/verify-funding`, sponsorToken, {}, 'POST');
  assert.equal(confirmed.value.funding_status, 'confirmed');
  const walkerList = await request('/v1/challenges', walkerToken);
  assert.equal(walkerList.value.challenges.length, 1);
  assert.equal('funding_invoice' in walkerList.value.challenges[0], false);
  assert.equal('funding_payment_hash' in walkerList.value.challenges[0], false);
  const detail = await request(`/v1/challenges/${challenge.value.id}`, walkerToken);
  assert.equal(detail.value.challenge.phase, 'active');
  assert.equal(detail.value.challenge.participant_count, 0);
  assert.equal('funding_invoice' in detail.value.challenge, false);
  assert.equal((await request(`/v1/challenges/${challenge.value.id}/join`, walkerToken, {}, 'POST')).status, 200);
  assert.equal((await request(`/v1/challenges/${challenge.value.id}/eligibility`, walkerToken)).value.eligible, false);
  const participants = await request(`/v1/challenges/${challenge.value.id}/participants`, walkerToken);
  assert.equal(participants.value.participants.length, 1);
  assert.equal(participants.value.participants[0].verified_steps, 0);
  assert.equal((await request(`/v1/challenges/${challenge.value.id}/participants`, sponsorToken)).status, 200);
  assert.equal((await request('/v1/admin/payouts/process', walkerToken, {}, 'POST')).status, 404);
});

test('APK download is public, served only from the configured file, and a missing file is 404 not 401', async t => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const directory = mkdtempSync(join(tmpdir(), 'walk-apk-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const apk = join(directory, 'release.apk');
  const service = { authenticate() { const error = new Error('Authentication required.'); error.status = 401; throw error; } };
  const missing = createHttpServer({ service, androidApkPath: apk });
  await new Promise(done => missing.listen(0, '127.0.0.1', done));
  t.after(() => missing.close());
  assert.equal((await fetch(`http://127.0.0.1:${missing.address().port}/download/android`)).status, 404);
  writeFileSync(apk, Buffer.from('PK-test-apk'));
  const response = await fetch(`http://127.0.0.1:${missing.address().port}/download/android`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/vnd.android.package-archive');
  assert.equal(await response.text(), 'PK-test-apk');
  const head = await fetch(`http://127.0.0.1:${missing.address().port}/download/android`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-length'), String('PK-test-apk'.length));
  assert.equal((await fetch(`http://127.0.0.1:${missing.address().port}/download/%2e%2e/release.apk`)).status, 401);
  // Resumable downloads: a phone that stalls asks for the rest, not the whole file again.
  const url = `http://127.0.0.1:${missing.address().port}/download/android`;
  assert.equal(response.headers.get('accept-ranges'), 'bytes');
  const part = await fetch(url, { headers: { range: 'bytes=3-6' } });
  assert.equal(part.status, 206); assert.equal(part.headers.get('content-range'), 'bytes 3-6/11'); assert.equal(await part.text(), 'test');
  const tail = await fetch(url, { headers: { range: 'bytes=-4' } }); assert.equal(tail.status, 206); assert.equal(await tail.text(), '-apk');
  const open = await fetch(url, { headers: { range: 'bytes=5-' } }); assert.equal(await open.text(), 'st-apk');
  assert.equal((await fetch(url, { headers: { range: 'bytes=99-' } })).status, 416);
});

test('web password field never demands more than the server and Android app accept', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.ok(!/minlength="(1[1-9]|[2-9]\d)"/.test(html.match(/<input id="password"[^>]*>/)[0]), 'password minlength must not exceed the 10-character server minimum');
});

test('public page forbids native form submission so a failed script load cannot put credentials in a URL', async t => {
  const publicHtml = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const server = createHttpServer({ service: { authenticate() { return { id: 'u' }; } }, publicHtml, publicScript: '//' });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${server.address().port}/`);
  assert.match(response.headers.get('content-security-policy'), /form-action 'none'/);
  assert.match(publicHtml.match(/<form[^>]*id="auth-form"[^>]*>/)[0], /method="post"/);
});

test('credentials and payment secrets are rejected when sent in a URL', async t => {
  const server = createHttpServer({ service: { authenticate() { return { id: 'u' }; } }, publicHtml: '<html></html>', publicScript: '//' });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const query of ['?password=abc', '?email=a%40b.c&Password=abc', '?token=zzz', '?payoutInvoice=fibt1', '?x=1&api_key=k']) {
    const response = await fetch(`${base}/${query}`);
    assert.equal(response.status, 400, query);
    assert.doesNotMatch(await response.text(), /abc|zzz|fibt1/);
  }
  assert.equal((await fetch(`${base}/health?v=2`)).status, 200);
});

test('HEAD works for the page, script and health so uptime checks and link previews succeed', async t => {
  const server = createHttpServer({ service: { authenticate() { throw new Error('should not authenticate'); } }, publicHtml: '<html></html>', publicScript: '//' });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ['/', '/health', '/assets/walk-web.js']) assert.equal((await fetch(`${base}${path}`, { method: 'HEAD' })).status, 200, path);
});
