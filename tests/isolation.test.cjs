// Integration test of the REAL client request path (src/api/client.ts, compiled on the fly) against the REAL backend (in-memory database, mock Fiber).
// Only expo-secure-store and the network latency are simulated. Proves a response that began under one account is never delivered once another account is active.
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path'); const ts = require('typescript'); const Module = require('node:module');

const secure = new Map();
const stubs = { 'expo-secure-store': { getItemAsync: async k => secure.get(k) ?? null, setItemAsync: async (k, v) => { secure.set(k, v); }, deleteItemAsync: async k => { secure.delete(k); }, WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1 } };
function load(file) {
  const src = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const m = new Module(file, module); m.filename = file; m.paths = module.paths;
  m.require = id => stubs[id] ?? (id.startsWith('.') ? load(path.join(path.dirname(file), id + '.ts')) : require(id));
  m._compile(src, file); return m.exports;
}

(async () => {
  const { openDatabase } = await import('../backend/src/database.mjs'); const { WalkService } = await import('../backend/src/walk-service.mjs');
  const { createHttpServer } = await import('../backend/src/http-server.mjs'); const { MockFiber } = await import('../backend/test-env/mock-fiber.mjs');
  const { DenyAllAttestationVerifier } = await import('../backend/src/attestation.mjs');
  const database = openDatabase(':memory:');
  const service = new WalkService({ walletEnabled: true, database, fiber: new MockFiber(), attestation: new DenyAllAttestationVerifier(), rewardNetwork: 'testnet', networkVerifier: async () => true });
  const server = createHttpServer({ service, allowedOrigins: [], publicHtml: '', publicScript: '', androidApkPath: '', requireHttps: false });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
  process.env.EXPO_PUBLIC_WALK_API_URL = `http://127.0.0.1:${port}`;
  const client = load(process.env.CLIENT_UNDER_TEST ?? path.join(__dirname, '..', 'src', 'api', 'client.ts'));

  // Two synthetic accounts that both have data of their own.
  const mk = async (tag) => { const r = await service.register({ email: `${tag}@iso.invalid`, password: 'iso-test-password-1', displayName: `Person ${tag}`, handle: `iso_${tag}` }); return r; };
  const A = await mk('aaa'), B = await mk('bbb');
  service.wallet.grantAccess(A.user.id, 'test'); service.wallet.grantAccess(B.user.id, 'test');
  service.createCommunity(service.authenticate(A.token), { name: 'Only A Community', description: 'private to A', visibility: 'private' });

  // Slow network: a request carrying A's token is delayed; B's is fast. Failing mode makes B's requests fail.
  const realFetch = global.fetch; let slowMs = 0, failB = false; const delivered = [];
  global.fetch = async (url, init = {}) => {
    const token = (init.headers?.authorization ?? '').replace('Bearer ', '');
    if (token === A.token && slowMs) await new Promise(r => setTimeout(r, slowMs));
    if (token === B.token && failB) throw new Error('network down');
    return realFetch(url, init);
  };
  const settled = (promise, ms) => Promise.race([promise.then(v => ({ value: v }), e => ({ error: e })), new Promise(r => setTimeout(() => r({ pending: true }), ms))]);
  const reads = { wallet: '/v1/wallet', challenges: '/v1/challenges', communities: '/v1/communities', friends: '/v1/friends', profile: '/v1/me', claims: '/v1/claims', sharing: '/v1/social/sharing?installId=iso-install-0001' };

  for (const [name, route] of Object.entries(reads)) {
    // A signed in; A's request is slow; A signs out; B signs in; A's response then arrives.
    await client.saveApiToken(A.token); slowMs = 120;
    const aRead = settled(client.apiRequest(route), 450);
    await new Promise(r => setTimeout(r, 20)); await client.clearApiToken(); await client.saveApiToken(B.token); slowMs = 0;
    const bRead = await settled(client.apiRequest(route), 450);
    const aResult = await aRead;
    assert.ok(aResult.pending, `${name}: the previous account's late response must never be delivered (got ${JSON.stringify(aResult).slice(0, 120)})`);
    assert.ok(!bRead.pending, `${name}: the new account's own request is delivered`);
    if (name === 'profile') assert.equal(bRead.value?.user?.handle, 'iso_bbb', 'profile shows the new account');
    if (name === 'communities') assert.ok(!JSON.stringify(bRead.value).includes('Only A Community'), 'B never sees A\'s private community');
  }
  // Rapid switching A -> B -> A -> B while A and B requests are both in flight: only the last account's response is delivered.
  slowMs = 80; await client.saveApiToken(A.token);
  const r1 = settled(client.apiRequest('/v1/me'), 400);
  await client.saveApiToken(B.token); const r2 = settled(client.apiRequest('/v1/me'), 400);
  await client.saveApiToken(A.token); const r3 = settled(client.apiRequest('/v1/me'), 400);
  await client.saveApiToken(B.token); slowMs = 0; const r4 = settled(client.apiRequest('/v1/me'), 400);
  const out = await Promise.all([r1, r2, r3, r4]);
  assert.ok(out[0].pending && out[1].pending && out[2].pending, 'every request started under an earlier account is dropped');
  assert.equal(out[3].value.user.handle, 'iso_bbb');
  // Sign-out during an outstanding request: nothing is delivered to the signed-out screens.
  await client.saveApiToken(A.token); slowMs = 100; const during = settled(client.apiRequest('/v1/wallet'), 400);
  await new Promise(r => setTimeout(r, 15)); await client.clearApiToken(); slowMs = 0;
  assert.ok((await during).pending, 'a response arriving after sign-out is dropped');
  // Session expiry: an invalid token yields 401 for the current account and the app clears the session; later reads are anonymous, not the old account's.
  await client.saveApiToken('expired-token'); await assert.rejects(client.apiRequest('/v1/me'), /./);
  assert.equal((await client.getSharedUser().catch(() => null)), null, 'expired session clears itself');
  assert.equal(await client.getApiToken(), null);
  // B's request failing must surface as B's own error, never fall back to A's data.
  await client.saveApiToken(B.token); failB = true; const failed = await settled(client.apiRequest('/v1/wallet'), 400);
  assert.ok(failed.error && !failed.value, 'a failed request for the new account shows an error, not old data'); failB = false;
  // The generation counter changes on every sign-in and sign-out (screens use it as a React key to discard in-memory data).
  let seen = 0; const off = client.subscribeAccountChange(() => { seen += 1; }); const g = client.getAccountGeneration();
  await client.saveApiToken(A.token); await client.clearApiToken(); off();
  assert.equal(seen, 2); assert.equal(client.getAccountGeneration(), g + 2);
  global.fetch = realFetch; server.close(); database.close?.();
  console.log('Account isolation integration assertions passed');
})().catch(error => { console.error(error); process.exit(1); });
