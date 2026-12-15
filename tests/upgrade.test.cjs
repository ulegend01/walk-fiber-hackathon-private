// UPGRADE REGRESSION: a phone that already runs the published Alpha 1 must keep its local profile, history,
// goal and sign-in when the new build is installed over it. Alpha 1's real source is read from git (tag-free: sanitized Alpha 1 commit (see ALPHA1)),
// the current source from the working tree; both run against the SAME on-disk SQLite file, with only expo-sqlite / expo-secure-store simulated.
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { execFileSync } = require('node:child_process'); const { DatabaseSync } = require('node:sqlite'); const ts = require('typescript'); const Module = require('node:module');
// Rewritten Alpha 1 commit. The three source blobs match the original byte for byte.
const ALPHA1 = 'c75e9d2cbda18cc724757b95632e63eebe4dc206';
const domain = require('../.domain-test-build/index.js');

function gitFile(rel) { return execFileSync('git', ['show', `${ALPHA1}:${rel}`], { encoding: 'utf8', maxBuffer: 1 << 24 }); }
const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'walk-upgrade-')), 'walk.db');
const secure = new Map();
function openDatabaseAsync() { // the subset of expo-sqlite the app uses, on a real SQLite file
  const db = new DatabaseSync(dbFile);
  return Promise.resolve({
    execAsync: async sql => { db.exec(sql); },
    runAsync: async (sql, ...p) => db.prepare(sql).run(...p.flat()),
    getAllAsync: async (sql, ...p) => db.prepare(sql).all(...p.flat()).map(r => ({ ...r })),
    getFirstAsync: async (sql, ...p) => { const r = db.prepare(sql).get(...p.flat()); return r ? { ...r } : null; },
    withTransactionAsync: async fn => { db.exec('BEGIN'); try { await fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
    closeAsync: async () => db.close(),
  });
}
const stubs = {
  'expo-sqlite': { openDatabaseAsync },
  'expo-secure-store': { getItemAsync: async k => secure.get(k) ?? null, setItemAsync: async (k, v) => { secure.set(k, v); }, deleteItemAsync: async k => { secure.delete(k); }, WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1 },
  'expo-crypto': { getRandomBytes: n => new Uint8Array(n).fill(7) },
  '../domain': domain, '../src/domain': domain,
};
function compile(source, name) {
  const out = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const m = new Module(name, module); m.filename = name; m.paths = module.paths;
  m.require = id => { if (id in stubs) return stubs[id]; throw new Error('unstubbed import ' + id + ' in ' + name); };
  m._compile(out, name); return m.exports;
}
const loadAlpha1 = rel => compile(gitFile(rel), `alpha1:${rel}`);
const loadNow = rel => compile(fs.readFileSync(rel, 'utf8'), `now:${rel}`);

(async () => {
  // 1. Alpha 1 phone: local subject id, profile with a non-default goal, tracked days, a joined challenge.
  const oldSession = loadAlpha1('src/data/session.ts'); const oldDb = loadAlpha1('src/data/database.ts');
  const subject = await oldSession.getOrCreateLocalSubjectId();
  await oldDb.saveProfile(subject, { displayName: 'Sly', handle: 'sly', bio: '', avatarUri: null, dailyStepGoal: 5000 });
  const oldProfile = await oldDb.getProfile(subject);
  assert.equal(oldProfile.dailyStepGoal, 5000);
  secure.set('walk.shared-session-token', 'alpha1-token');           // signed in to a shared account on Alpha 1
  const keysBefore = [...secure.keys()].sort();
  const raw = new DatabaseSync(dbFile);
  raw.prepare("INSERT INTO verified_daily_activity (user_id, local_date, steps, source, captured_at, goal_steps) VALUES (?,?,?,?,?,?)").run(oldProfile.id, "2026-12-09", 1091, "health-connect", new Date().toISOString(), 5000);
  raw.close();
  await (await oldDb.getDatabase()).closeAsync();

  // 2. New build over the same storage (no data cleared).
  const newSession = loadNow('src/data/session.ts'); const newDb = loadNow('src/data/database.ts');
  const subjectAfter = await newSession.getOrCreateLocalSubjectId();
  assert.equal(subjectAfter, subject, 'the local subject id must not change across the update');
  const kept = await newDb.getProfile(subjectAfter);
  assert.ok(kept, 'the Alpha 1 profile must still be found: otherwise startup routes the user to the welcome screen');
  assert.equal(kept.dailyStepGoal, 5000); assert.equal(kept.handle, 'sly'); assert.equal(kept.displayName, 'Sly');
  const db2 = new DatabaseSync(dbFile);
  assert.equal(db2.prepare('SELECT steps FROM verified_daily_activity WHERE local_date=?').get('2026-12-09').steps, 1091, 'tracked history survives the migration');
  assert.ok(db2.prepare("SELECT name FROM sqlite_master WHERE name='sponsor_drafts'").get(), 'the additive migration ran');
  assert.equal(db2.prepare('SELECT goal_steps g FROM verified_daily_activity WHERE local_date=?').get('2026-12-09').g, 5000, 'a stored day keeps the goal it was recorded with');
  db2.close();

  // 3. Sign-in persistence: same secure-store keys, token untouched by startup.
  assert.equal(secure.get('walk.shared-session-token'), 'alpha1-token');
  assert.deepEqual([...secure.keys()].sort(), keysBefore, 'startup adds no key and removes none');
  const clientSrc = fs.readFileSync('src/api/client.ts', 'utf8');
  assert.ok(clientSrc.includes("'walk.shared-session-token'") && gitFile('src/api/client.ts').includes("'walk.shared-session-token'"), 'token key name is unchanged since Alpha 1');
  assert.ok(fs.readFileSync('src/data/session.ts', 'utf8').includes("'walk.local-session-id'") && gitFile('src/data/session.ts').includes("'walk.local-session-id'"), 'subject-id key name is unchanged since Alpha 1');

  // 4. Startup routing: existing profile -> app, never the welcome screen; a brand-new phone (no profile) -> welcome.
  const entry = fs.readFileSync('app/index.tsx', 'utf8');
  assert.ok(/profile \? stepRoute\(state\.step\) : '\/welcome'/.test(entry), 'a stored profile routes to the app (or to the setup step it stopped on)');
  const onboarding = fs.readFileSync('src/data/onboarding.ts', 'utf8');
  assert.ok(/if \(!raw\) return \{ step: 'done' \}/.test(onboarding), 'nothing stored means setup is done, so people who installed earlier are never sent through setup or asked for a goal again');
  secure.delete('walk.local-session-id');
  const fresh = await newSession.getOrCreateLocalSubjectId();
  assert.equal(await newDb.getProfile(fresh), null, 'a brand-new local id has no profile (fresh install shows the welcome screen)');
  // Registration: the profile and setup step must exist BEFORE the app is told the account changed (the sign-in-again bug).
  const api = fs.readFileSync('src/api/client.ts', 'utf8');
  assert.ok(api.indexOf('await saveApiToken(result.token, false)') < api.indexOf('await setup?.(result.user)') && api.indexOf('await setup?.(result.user)') < api.lastIndexOf('announceAccountChange();'), 'setup runs after the token is stored and before the account change is announced');
  assert.ok(/authenticateSharedAccount\(mode, \{[^]*?\}, async user =>/.test(fs.readFileSync('app/auth.tsx', 'utf8')), 'auth screen writes the local profile inside the setup hook');
  assert.ok(fs.readFileSync('app/settings.tsx', 'utf8').includes("saveDailyGoal(amount, 'settings')") && fs.readFileSync('app/onboarding.tsx', 'utf8').includes('saveDailyGoal('), 'every goal edit goes through saveDailyGoal so the account and every screen update together');
  console.log('Alpha 1 -> current upgrade assertions passed');
})().catch(e => { console.error(e); process.exit(1); });
