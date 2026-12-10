// End-to-end sponsor + participant journeys over HTTP against the running FIXTURE server (mock Fiber, synthetic accounts). Read-only against nothing live.
// Prints each step and the ledger/database effect. Usage: node --no-warnings backend/test-env/journey.mjs [http://127.0.0.1:8788]
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
const B = process.argv[2] ?? 'http://127.0.0.1:8788';
const db = new DatabaseSync('backend/test-env/data/fixtures.sqlite', { readOnly: true });
const call = async (p, t, o = {}) => { const r = await fetch(B + p, { ...o, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) } }); const body = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, body }; };
const post = (p, t, b = {}) => call(p, t, { method: 'POST', body: JSON.stringify(b) });
const login = async n => (await post('/v1/auth/login', null, { email: `${n}@fixtures.invalid`, password: 'fixture-password-1' })).body.token;
const ledger = () => BigInt(db.prepare('SELECT COALESCE(SUM(delta_shannons),0) s FROM wallet_ledger').get().s);
const bal = async t => BigInt((await call('/v1/wallet', t)).body.availableShannons);
const CKB = 100000000n; const fmt = s => (Number(s) / 1e8).toFixed(2) + ' CKB';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const step = (n, text) => console.log(`${String(n).padStart(2)}. ${text}`);
const day = d => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
let n = 0;

async function runCampaign(label, sponsorName, mode, milestones, walkerNames) {
  console.log(`\n=== ${label} ===`);
  const sp = await login(sponsorName);
  const grantBefore = (await call('/v1/sponsor/dashboard', sp)).body.grant;
  const input = { title: `FIXTURE JOURNEY ${label}`, description: 'FIXTURE: synthetic journey. Mock payments only.', startsOn: day(0), endsOn: day(1), claimDeadline: day(8), targetSteps: milestones.at(-1).targetSteps, budgetShannons: String(9n * CKB / 10n), cumulative: mode === 'cumulative', milestones: milestones.map(m => ({ targetSteps: m.targetSteps, rewardShannons: String(m.reward) })) };
  const created = await post('/v1/sponsor/challenges', sp, input); assert.ok(created.ok, JSON.stringify(created.body));
  const id = created.body.id ?? created.body.challenge?.id;
  step(++n, `sponsor created ${mode} campaign: budget ${fmt(input.budgetShannons)}, ${created.body.maxRewardedParticipants ?? created.body.challenge?.maxRewardedParticipants ?? '?'} places; allowance ${fmt(grantBefore.availableShannons)} before`);
  const funded = await post(`/v1/challenges/${id}/verify-funding`, sp); assert.ok(funded.ok, JSON.stringify(funded.body));
  const grantAfter = (await call('/v1/sponsor/dashboard', sp)).body.grant;
  step(++n, `mock funding confirmed; allowance now ${fmt(grantAfter.availableShannons)}; ledger sum ${ledger()}`); assert.equal(ledger(), 0n);
  const tokens = []; const joins = [];
  for (const w of walkerNames) { const t = await login(w); tokens.push(t); const j = await post(`/v1/challenges/${id}/join`, t); joins.push(j); }
  step(++n, `joins: ${joins.map((j, i) => `${walkerNames[i].replace('fixture-', '')} ${j.ok ? 'reserved a place' : 'refused (' + (j.body.error ?? j.status).slice(0, 48) + ')'}`).join('; ')}`);
  const reservedRows = db.prepare('SELECT user_id,reserved_shannons FROM reward_places WHERE challenge_id=?').all(id);
  step(++n, `database: ${reservedRows.length} reward places, reserved ${fmt(reservedRows.reduce((s, r) => s + BigInt(r.reserved_shannons), 0n))}`);
  const lastRefused = joins.filter(j => !j.ok).length; assert.ok(reservedRows.length === joins.filter(j => j.ok).length);
  await sleep(9000);
  // Each joined walker submits activity of a different size (rate limit 240 steps/minute, so duration scales with count).
  const counts = [20, 10, 5, 3]; const ev = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (!joins[i].ok) continue; const dur = Math.ceil(counts[i] / 3.5) * 1000; const end = Date.now() - 500 - i * 0; const start = end - dur;
    const nonce = (await post(`/v1/testnet-demo/challenges/${id}/activity/nonce`, tokens[i])).body.nonce;
    const r = await post(`/v1/testnet-demo/challenges/${id}/activity`, tokens[i], { nonce, timezone: 'UTC', deviceId: `fixture-journey-${label}-${i}-install`, records: [{ recordId: `jr-${label}-${i}`, dataOrigin: 'com.android.healthconnect.phone.fixture', recordingMethod: 2, startTime: new Date(start).toISOString(), endTime: new Date(end).toISOString(), count: counts[i] }] });
    ev.push({ i, r }); await sleep(30);
  }
  step(++n, `evidence: ${ev.map(e => `${walkerNames[e.i].replace('fixture-', '')} ${e.r.ok ? e.r.body.totalSteps + ' steps pending' : 'REFUSED ' + (e.r.body.error ?? '').slice(0, 60)}`).join('; ')}`);
  
  // Sponsor reviews every pending submission (hard checks still enforced server-side).
  const reviews = (await call(`/v1/testnet-demo/challenges/${id}/reviews`, sp)).body.reviews;
  for (const r of reviews) { const a = await post(`/v1/testnet-demo/reviews/${r.id}`, sp, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true }); assert.ok(a.ok, JSON.stringify(a.body)); }
  step(++n, `sponsor approved ${reviews.length} submissions (states: ${(await call(`/v1/testnet-demo/challenges/${id}/reviews`, sp)).body.reviews.map(r => r.reviewState).join(', ')})`);
  const before = []; const claims = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (!joins[i].ok) { const bad = await post(`/v1/wallet/claim-milestones/${id}`, tokens[i]); claims.push({ i, bad }); continue; }
    before.push(await bal(tokens[i]));
  }
  let k = 0; const gained = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (!joins[i].ok) continue; const b0 = before[k++]; const c = await post(`/v1/wallet/claim-milestones/${id}`, tokens[i]);
    gained.push(`${walkerNames[i].replace('fixture-', '')}: ${c.ok ? '+' + fmt((await bal(tokens[i])) - b0) : 'refused (' + (c.body.error ?? '').slice(0, 60) + ')'}`);
  }
  step(++n, `claims (mock wallet credits): ${gained.join('; ')}`);
  step(++n, `the walker who was refused a place cannot claim: ${claims.map(x => x.bad.ok ? 'UNEXPECTEDLY OK' : 'refused (' + (x.bad.body.error ?? '').slice(0, 50) + ')').join('')}`);
  const places = db.prepare('SELECT reserved_shannons r,claimed_shannons c,released_shannons x FROM reward_places WHERE challenge_id=?').all(id);
  step(++n, `database: reserved ${fmt(places.reduce((s, p) => s + BigInt(p.r), 0n))}, claimed ${fmt(places.reduce((s, p) => s + BigInt(p.c), 0n))}, released ${fmt(places.reduce((s, p) => s + BigInt(p.x), 0n))}; ledger sum ${ledger()}`); assert.equal(ledger(), 0n);
  const close = await post(`/v1/wallet/close-campaign/${id}`, sp);
  step(++n, `closing before the claim deadline: ${close.ok ? 'UNEXPECTEDLY CLOSED' : 'refused (' + (close.body.error ?? '').slice(0, 80) + ')'}`);
  return { id, gained };
}

const ms = (a, b, c) => [{ targetSteps: 4, reward: a }, { targetSteps: 8, reward: b }, { targetSteps: 16, reward: c }];
await runCampaign('cumulative', 'fixture-sponsor-4', 'cumulative', ms(5000000n, 10000000n, 15000000n), ['fixture-walker-1', 'fixture-walker-2', 'fixture-walker-3', 'fixture-walker-4']);
await runCampaign('highest-only', 'fixture-sponsor-5', 'highest', ms(5000000n, 10000000n, 15000000n), ['fixture-walker-1', 'fixture-walker-2', 'fixture-walker-3']);
// Closure and return of genuinely unused funds, on the pre-seeded campaign that has already ended.
const s1 = await login('fixture-sponsor-1'); const dash = (await call('/v1/sponsor/dashboard', s1)).body.challenges[0];
const b1 = await bal(s1); const ref = await post(`/v1/wallet/refund/${dash.id}`, s1);
console.log(`\n=== Ended campaign (seeded) ===\n${++n}. unused funds returned to sponsor wallet: ${ref.ok ? '+' + fmt((await bal(s1)) - b1) : 'refused (' + (ref.body.error ?? '').slice(0, 80) + ')'}; ledger sum ${ledger()}`);
assert.equal(ledger(), 0n); console.log('\nJourney finished: ledger balanced.');
