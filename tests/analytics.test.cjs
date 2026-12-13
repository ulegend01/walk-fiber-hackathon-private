// ANALYTICS DELIVERY: the real src/data/analytics.ts, with only the phone's SQLite, SecureStore and network simulated.
// Events must survive a failed send, a lost response and an app restart, never double count, and never carry unlisted data.
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite'); const ts = require('typescript'); const Module = require('node:module');

const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'walk-analytics-')), 'walk.db');
const secure = new Map();
const server = { seen: new Set(), received: [], mode: 'ok' };
const database = () => { const db = new DatabaseSync(dbFile); return {
  execAsync: async sql => { db.exec(sql); }, runAsync: async (sql, ...p) => db.prepare(sql).run(...p.flat()),
  getAllAsync: async (sql, ...p) => db.prepare(sql).all(...p.flat()).map(r => ({ ...r })),
}; };
const stubs = {
  'expo-constants': { __esModule: true, default: { expoConfig: { version: '1.4.10', android: { versionCode: 20 } } } },
  'expo-crypto': { getRandomBytes: n => crypto.randomBytes(n) },
  'expo-secure-store': { getItemAsync: async k => secure.get(k) ?? null, setItemAsync: async (k, v) => { secure.set(k, v); } },
  'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
  '../api/client': { API_URL: 'http://walk.test', isSharedBackendConfigured: () => true, apiRequest: async (_path, options) => {
    const body = JSON.parse(options.body);
    if (server.mode === 'down') throw new Error('Network request failed');
    for (const event of body.events) { if (!server.seen.has(event.eventId)) { server.seen.add(event.eventId); server.received.push({ ...event, appVersion: body.appVersion, build: body.build }); } }
    if (server.mode === 'lose-response') { server.mode = 'ok'; throw new Error('Walk took too long to respond.'); }
    return { accepted: body.events.length };
  } },
  './database': { getDatabase: async () => database() }, './install': { getInstallId: async () => 'a'.repeat(32) },
};
function load(rel) {
  const out = ts.transpileModule(fs.readFileSync(rel, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const m = new Module(rel, module); m.filename = rel; m.paths = module.paths;
  m.require = id => { if (id in stubs) return stubs[id]; throw new Error('unstubbed import ' + id); };
  m._compile(out, rel); return m.exports;
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const queued = () => new DatabaseSync(dbFile).prepare('SELECT * FROM analytics_queue').all();

(async () => {
  const a = load('src/data/analytics.ts');
  assert.equal(a.errorCode(new Error('GET https://pc.example/v1/me?token=abc failed: Network request failed')), 'network', 'error codes never echo the message');
  assert.equal(a.errorCode(new Error('Walk took too long to respond.')), 'timeout');

  server.mode = 'down';
  a.track('first_launch'); a.track('goal_set', { source: 'onboarding', steps: 8000, password: 'hunter2', reason: 'has bad chars!' }); a.track('health_connect_permission', { status: 'denied' });
  await wait(100);
  assert.equal(queued().length, 3, 'events are stored on the phone before any send');
  assert.deepEqual(JSON.parse(queued().find(r => r.name === 'goal_set').props), { source: 'onboarding' }, 'unlisted keys and unsafe values never leave the phone');

  await a.flush();
  assert.equal(queued().length, 3, 'a failed send keeps every event');

  server.mode = 'lose-response';
  await a.flush(); // the server stores them, but the response is lost
  assert.equal(server.received.length, 3);
  assert.equal(queued().length, 3, 'without a confirmation the events stay queued');

  await a.flush(); // the retry resends the same ids
  assert.equal(server.received.length, 3, 'the server ignores ids it already has: no double counting');
  assert.equal(queued().length, 0, 'confirmed events leave the queue');
  assert.ok(server.received.every(e => e.appVersion === '1.4.10' && e.build === 20 && /^e[0-9a-f]{20}$/.test(e.eventId)), 'every batch carries version and build; ids are random');

  // An app restart: a second module instance reads what the first left in the queue.
  server.mode = 'down'; a.track('app_open', { kind: 'return' }); await wait(100);
  const b = load('src/data/analytics.ts'); server.mode = 'ok'; await b.flush();
  assert.equal(server.received.length, 4); assert.equal(queued().length, 0);

  for (let i = 0; i < 320; i += 1) a.track('screen_view', { screen: 'home' });
  await wait(1500);
  assert.ok(queued().length <= 301, 'the queue is capped so a long offline spell cannot fill the phone');
  console.log('analytics delivery assertions passed'); process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
