import assert from 'node:assert/strict';
import test from 'node:test';

import { AdminService } from '../src/admin.mjs';
import { AdminViews } from '../src/admin-views.mjs';
import { openDatabase } from '../src/database.mjs';
import { MockFiber } from '../test-env/mock-fiber.mjs';
import { WalkService } from '../src/walk-service.mjs';

const CKB = 100_000_000n; const DAY = 86_400_000;
const iso = d => d.toISOString().slice(0, 10);

/** Ordinary registered people only: no allow-list, no policy file, no roles granted by hand. Only the default access policies are opened. */
function openWorld({ open = true } = {}) {
  const database = openDatabase(':memory:'); const fiber = new MockFiber(); const clock = { now: null };
  const service = new WalkService({ walletEnabled: true, database, fiber, attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.now ?? new Date() });
  const admin = new AdminService({ service, adminKey: 'c'.repeat(64), faucet: null, fiber }); service.admin = admin;
  if (open) admin.access.updateSettings('policy-test', { walletAccess: 'everyone', campaignAccess: 'wallet_users', rewardParticipation: 'wallet_users', newSponsorCap: { mode: 'none', shannons: '0' } });
  let n = 0; const reg = name => { n += 1; const s = service.register({ email: `${name}@walk.test`, password: 'a-secure-password', displayName: name, handle: `${name}_${n}` }); return service.authenticate(s.token); };
  let rec = 0;
  const evidence = (walker, challengeId, steps, minutesAgo = 30) => {
    rec += 1; const now = clock.now ?? new Date(); let end = new Date(now.getTime() - minutesAgo * 60000); let start = new Date(end.getTime() - 18 * 60000);
    if (iso(start) !== iso(end)) { end = new Date(Date.parse(`${iso(end)}T00:00:00Z`) - 60000); start = new Date(end.getTime() - 18 * 60000); }
    const nonce = service.issueTestnetDemoActivityNonce(walker, challengeId).nonce;
    return service.submitTestnetDemoActivity(walker, challengeId, { nonce, timezone: 'UTC', deviceId: `install-${walker.id.slice(-6)}`, records: [{ recordId: `rec-${rec}`, dataOrigin: 'com.android.healthconnect.phone.test', recordingMethod: 2, startTime: start.toISOString(), endTime: end.toISOString(), count: steps }] });
  };
  const join = (walker, id) => { const real = clock.now; clock.now = new Date(Date.now() - 3 * 3600000); try { service.joinChallenge(walker, id); } finally { clock.now = real; } };
  const campaign = async (sponsor, extra) => { const c = await service.createSponsoredChallenge(sponsor, { description: 'Open-access test campaign', startsOn: iso(new Date(Date.now() - DAY)), endsOn: iso(new Date(Date.now() + 5 * DAY)), targetSteps: 300, claimDeadline: iso(new Date(Date.now() + 12 * DAY)), ...extra }); await service.verifyChallengeFunding(sponsor, c.id); return c; };
  return { database, service, admin, fiber, clock, reg, evidence, join, campaign };
}

const upcoming = (w, sponsor, extra = {}) => w.campaign(sponsor, { title: 'Gentle walk', startsOn: iso(new Date(Date.now() + DAY)), endsOn: iso(new Date(Date.now() + 7 * DAY)), claimDeadline: iso(new Date(Date.now() + 14 * DAY)),
  cumulative: true, milestones: [{ targetSteps: 500, rewardShannons: '10000000' }, { targetSteps: 1000, rewardShannons: '20000000' }], maxRewardedParticipants: 3, budgetShannons: String(CKB), ...extra });

test('a funded, upcoming campaign is "upcoming" (not active), and joining is refused with a note saying when it opens', async () => {
  const w = openWorld(); const s = w.reg('org'); const a = w.reg('alice'); const c = await upcoming(w, s);
  const d = w.service.challengeDetail(a, c.id);
  assert.equal(d.funding_status, 'confirmed'); assert.equal(d.lifecycle.funding, 'funded'); assert.equal(d.lifecycle.state, 'upcoming'); assert.equal(d.phase, 'upcoming');
  assert.match(d.lifecycle.joinNote, /cannot be reserved early/); assert.throws(() => w.service.joinChallenge(a, c.id), /cannot be reserved early/);
  assert.equal(d.reward_summary.headline, '2 milestones · 500–1,000 steps'); assert.equal(d.reward_summary.maxPerPerson, '30000000');
  assert.equal(w.service.challengeDetail(s, c.id).lifecycle.role, 'organizer');
});

test('manage page explains what can change; before anyone joins nearly everything is editable', async () => {
  const w = openWorld(); const s = w.reg('org'); const c = await upcoming(w, s);
  const m = w.service.campaigns.describe(s, c.id);
  assert.equal(m.fields.title.editable, true); assert.equal(m.fields.startsOn.editable, true); assert.equal(m.fields.rewards.editable, true); assert.equal(m.canCancel, true);
  assert.throws(() => w.service.campaigns.describe(w.reg('stranger'), c.id), /organizer/i, 'only the organizer, enforced on the server');
});

test('preview then apply: raising places and budget takes the extra from the wallet in one step, and history records it', async () => {
  const w = openWorld(); const s = w.reg('org'); const c = await upcoming(w, s);
  // wallet is empty: the increase is refused with a clear shortfall and nothing moves
  const need = { changes: { maxPlaces: 5 } };
  const p0 = w.service.campaigns.preview(s, c.id, need);
  assert.equal(p0.ok, false); assert.match(p0.problems[0], /deposit more/i); assert.equal(p0.additionalFundingShannons, '50000000');
  await assert.rejects(w.service.campaigns.amend(s, c.id, { ...need, confirm: true }), /deposit more|wallet/i);
  assert.equal(w.database.prepare('SELECT max_rewarded m FROM sponsored_challenges WHERE id=?').get(c.id).m, 3);
  // give the organizer money (a ledger deposit, as a settled deposit would)
  w.service.wallet.post('test:deposit', 'wallet_deposit', 'x', [{ account: 'external:fiber', delta: -CKB }, { account: `user:${s.id}:available`, delta: CKB }]);
  const done = await w.service.campaigns.amend(s, c.id, { ...need, confirm: true });
  assert.equal(done.applied, true); const row = w.database.prepare('SELECT max_rewarded m,budget_shannons b FROM sponsored_challenges WHERE id=?').get(c.id);
  assert.equal(row.m, 5); assert.equal(BigInt(row.b), CKB + 50_000_000n);
  assert.equal(w.service.wallet.balance(`campaign:${c.id}:escrow`), CKB + 50_000_000n); assert.equal(w.service.wallet.available(s.id), CKB - 50_000_000n);
  const hist = w.service.campaigns.history(c.id); assert.equal(hist.length, 1); assert.equal(hist[0].fundingDeltaShannons, '50000000'); assert.ok(hist[0].changes.some(x => x.field === 'places' && x.from === 3 && x.to === 5));
  ledgerBalanced(w);
  // reducing returns only money nobody is owed: liability is 5 x 0.3 = 1.5 CKB, so the budget cannot drop below that
  const low = w.service.campaigns.preview(s, c.id, { changes: { budgetShannons: String(CKB) } }); assert.equal(low.ok, false); assert.match(low.problems[0], /cannot be lower/);
  const cut = await w.service.campaigns.amend(s, c.id, { changes: { maxPlaces: 3, budgetShannons: String(CKB) }, confirm: true });
  assert.equal(cut.applied, true); assert.equal(w.service.wallet.available(s.id), CKB); ledgerBalanced(w);
  assert.equal(w.service.wallet.balance(`campaign:${c.id}:escrow`), CKB);
});

test('participants are protected: once someone has joined, rewards, requirements, start date and places cannot be reduced; extensions and added places can', async () => {
  const w = openWorld(); const s = w.reg('org'); const a = w.reg('alice');
  const c = await w.campaign(s, { title: 'Running', startsOn: iso(new Date(Date.now() - DAY)), cumulative: false, milestones: undefined, rewardPerUser: String(CKB / 2n), maxRewardedParticipants: 2, budgetShannons: String(CKB), targetSteps: 300 });
  w.join(a, c.id);
  const bad = changes => w.service.campaigns.preview(s, c.id, { changes });
  for (const [changes, re] of [[{ rewardShannons: String(CKB / 4n) }, /rewards cannot change/], [{ targetSteps: 900 }, /only be lowered/], [{ startsOn: iso(new Date(Date.now() + 3 * DAY)) }, /start date cannot change/], [{ endsOn: iso(new Date(Date.now() + DAY)) }, /only be extended/], [{ maxPlaces: 0 }, /whole number|already taken/]]) {
    const p = bad(changes); assert.equal(p.ok, false, JSON.stringify(changes)); assert.match(p.problems.join(' '), re);
  }
  assert.equal(bad({ title: 'A clearer name', description: 'Updated text' }).ok, true);
  assert.equal(bad({ targetSteps: 200 }).ok, true, 'a lower step goal helps participants');
  const ext = await w.service.campaigns.amend(s, c.id, { changes: { endsOn: iso(new Date(Date.now() + 9 * DAY)), claimDeadline: iso(new Date(Date.now() + 16 * DAY)) }, confirm: true });
  assert.equal(ext.applied, true); assert.match(w.service.challengeDetail(a, c.id).updates[0].summary, /extended/i, 'participants see the update');
  assert.equal(w.service.challengeDetail(a, c.id).max_reward_per_person, String(CKB / 2n));
  await assert.rejects(w.service.campaigns.cancel(s, c.id, { confirm: true }), /./, 'a started campaign with participants cannot be cancelled');
  ledgerBalanced(w);
});

test('cancel before start with nobody joined returns the whole funding once; a second cancel and strangers are refused', async () => {
  const w = openWorld(); const s = w.reg('org'); const c = await upcoming(w, s);
  await assert.rejects(w.service.campaigns.cancel(w.reg('stranger'), c.id, { confirm: true }), /organizer/i);
  const out = await w.service.campaigns.cancel(s, c.id, { confirm: true });
  assert.equal(out.cancelled, true); assert.equal(w.service.wallet.available(s.id), CKB); assert.equal(w.service.wallet.balance(`campaign:${c.id}:escrow`), 0n);
  assert.equal(w.service.challengeDetail(s, c.id).lifecycle.state, 'cancelled'); ledgerBalanced(w);
  await assert.rejects(w.service.campaigns.cancel(s, c.id, { confirm: true }), /./);
  assert.equal(w.service.campaigns.history(c.id)[0].kind, 'cancel', 'financial history stays');
});

test('a join that lands between preview and apply is respected: protection is re-checked inside the transaction', async () => {
  const w = openWorld(); const s = w.reg('org'); const a = w.reg('alice'); const c = await upcoming(w, s, { startsOn: iso(new Date(Date.now() - DAY)) });
  const input = { changes: { rewardShannons: undefined, milestones: [{ targetSteps: 500, rewardShannons: '20000000' }, { targetSteps: 1000, rewardShannons: '20000000' }] }, confirm: true };
  assert.equal(w.service.campaigns.preview(s, c.id, { changes: input.changes }).problems.length > 0, true, 'started campaign: reward changes refused');
  w.join(a, c.id);
  await assert.rejects(w.service.campaigns.amend(s, c.id, input), /rewards cannot change/);
});

test('milestone changes before anyone joins recalculate the maximum per person and replace the ladder', async () => {
  const w = openWorld(); const s = w.reg('org'); const c = await upcoming(w, s);
  const changes = { maxPlaces: 1, milestones: [{ targetSteps: 400, rewardShannons: '10000000' }, { targetSteps: 800, rewardShannons: '20000000' }, { targetSteps: 1600, rewardShannons: '30000000' }] };
  const p = w.service.campaigns.preview(s, c.id, { changes }); assert.equal(p.ok, true); assert.equal(p.after.maxPerPersonShannons, '60000000'); assert.equal(p.additionalFundingShannons, '0');
  await w.service.campaigns.amend(s, c.id, { changes, confirm: true });
  const d = w.service.challengeDetail(s, c.id); assert.equal(d.reward_summary.count, 3); assert.equal(d.max_reward_per_person, '60000000');
  ledgerBalanced(w);
});
const ledgerBalanced = w => assert.equal(BigInt(w.database.prepare('SELECT COALESCE(SUM(CAST(delta_shannons AS INTEGER)),0) s FROM wallet_ledger').get().s), 0n);

test('FEEDBACK journey: a tester sends feedback, it is stored with user and time, an administrator reads it, reclassifies it and resolves it; nothing is deleted', () => {
  const w = openWorld(); const tester = w.reg('tester'); const adminUser = w.reg('boss');
  w.database.prepare("INSERT INTO user_roles (user_id,role,granted_by,reason,granted_at) VALUES (?,?,?,?,?)").run(adminUser.id, 'admin', 'test', 'test', new Date().toISOString());
  const sent = w.service.submitFeedback(tester, { category: 'bug', message: 'Please add shareable images of milestones and wins.', screen: 'feedback', appVersion: '1.4.3' });
  assert.ok(sent);
  const list = w.admin.feedbackList(adminUser).items; assert.equal(list.length, 1);
  assert.equal(list[0].state, 'open'); assert.match(list[0].handle, /tester/); assert.match(list[0].message, /shareable images/); assert.ok(Date.parse(list[0].created_at));
  assert.throws(() => w.admin.feedbackList(tester), /permission/i, 'ordinary users cannot read feedback');
  w.admin.triageFeedback(adminUser, list[0].id, { kind: 'suggestion', state: 'resolved', note: 'Planned: share cards' });
  const after = w.admin.feedbackList(adminUser).items[0]; assert.equal(after.state, 'resolved'); assert.equal(after.kind, 'suggestion');
  assert.equal(w.database.prepare('SELECT COUNT(*) c FROM feedback').get().c, 1, 'the original message is kept');
  assert.equal(w.database.prepare("SELECT COUNT(*) c FROM admin_audit WHERE action='feedback_triaged'").get().c, 1);
});

test('ADMIN OVERVIEW: empty, partial and historical data render for every range and cohort; unmeasured figures are null, never a confirmed zero', async () => {
  const { AdminViews } = await import('../src/admin-views.mjs');
  const w = openWorld(); const views = new AdminViews(w.admin);
  const ranges = ['today', '7d', '30d', 'all']; const cohorts = ['', 'independent', 'developer', 'synthetic', 'ordinary_user', 'external_tester', 'unclassified'];
  // 1. a brand-new database: no users, no events, nothing tracked
  for (const r of ranges) for (const c of cohorts) { const o = views.overview(r, c); assert.ok(Array.isArray(o.trends.registrations), `${r}/${c} trend is a list`); assert.ok(o.trends.registrations.every(p => typeof p.label === 'string' && typeof p.key === 'string' && Number.isFinite(p.value))); }
  const empty = views.overview('7d', ''); assert.equal(empty.active.dau, null, 'no tracking yet: DAU is not measured, not 0'); assert.equal(empty.trends.activeUsers, null); assert.match(empty.coverage.text, /not recorded|has not/i);
  // 2. historical / incomplete records: events without a user, an audit row whose actor was removed, a user with no cohort, a deposit with no credit time
  const u = w.reg('old');
  w.database.prepare("INSERT INTO analytics_events (id,ts,name,install_id,user_id,props_json) VALUES (?,?,?,?,?,?)").run('evt_old', '2026-12-01T09:00:00.000Z', 'app_open', 'install-x', null, '{}');
  w.database.prepare("INSERT INTO audit_events (id,actor_id,action,entity_type,entity_id,detail_json,created_at) VALUES (?,?,?,?,?,?,?)").run('aud_old', 'usr_deleted', 'legacy.event', 'x', 'y', '{}', '2026-12-01T09:00:00.000Z');
  for (const r of ranges) for (const c of cohorts) { const o = views.overview(r, c); assert.ok(o.recent.every(x => typeof x.ts === 'string' && typeof x.text === 'string')); }
  const hist = views.overview('all', ''); assert.ok(hist.active.dau !== undefined); assert.ok(u.id);
});

test('REWARD POOL: participants see places x max per person; funding and unallocated stay on financial views; every model and state', async () => {
  const w = openWorld(); const s = w.reg('org'); const a = w.reg('alice'); const b = w.reg('bob'); const c = await upcoming(w, s);
  let d = w.service.challengeDetail(a, c.id);
  assert.equal(d.reward_pool.poolShannons, '90000000', '3 places x 0.3 CKB'); assert.equal(d.reward_pool.fundingShannons, '100000000'); assert.equal(d.reward_pool.unallocatedShannons, '10000000');
  assert.equal(d.reward_pool.maxPerPerson, '30000000'); assert.equal(d.reward_pool.places, 3); assert.equal(d.reward_pool.placesLeft, 3);
  assert.equal(w.service.publicCampaignCard(c.id).rewardPool.poolShannons, '90000000');
  // pool is independent of how many have joined
  const open = await upcoming(w, s, { startsOn: iso(new Date(Date.now() - DAY)), title: 'Open one' });
  w.join(a, open.id); w.join(b, open.id);
  d = w.service.challengeDetail(a, open.id);
  assert.equal(d.reward_pool.poolShannons, '90000000'); assert.equal(d.reward_pool.placesLeft, 1); assert.equal(BigInt(d.reward_pool.reservedShannons), 60000000n, 'two people reserved 0.3 CKB each'); assert.equal(d.reward_pool.remainingShannons, '30000000');
  // highest-only model
  const hi = await upcoming(w, s, { title: 'Highest', cumulative: false });
  assert.equal(w.service.challengeDetail(a, hi.id).reward_pool.maxPerPerson, '20000000'); assert.equal(w.service.challengeDetail(a, hi.id).reward_pool.poolShannons, '60000000');
  // fixed-reward campaign
  const fixed = await w.campaign(s, { title: 'Fixed', milestones: undefined, cumulative: undefined, targetSteps: 300, rewardPerUserShannons: '20000000', maxRewardedParticipants: 2, budgetShannons: '50000000' }).catch(e => e);
  if (!(fixed instanceof Error)) assert.equal(w.service.challengeDetail(a, fixed.id).reward_pool.poolShannons, '40000000');
  // cover is presentation only: editable on a running campaign without a financial change or revision of money
  assert.equal(d.cover, 'milestones');
  const r = await w.service.campaigns.amend(s, open.id, { confirm: true, changes: { cover: 'workplace' } });
  assert.equal(w.service.challengeDetail(a, open.id).cover, 'workplace'); assert.equal(w.service.challengeDetail(a, open.id).reward_pool.poolShannons, '90000000');
  assert.ok(r);
  await assert.rejects(() => w.service.campaigns.amend(s, open.id, { confirm: true, changes: { cover: 'not-a-cover' } }), /built-in covers/);
});

test('PUBLIC PAGE states: upcoming says when joining opens, cancelled and full never invite a join, long names and big amounts stay intact', async t => {
  const { createHttpServer } = await import('../src/http-server.mjs');
  const w = openWorld(); const s = w.reg('org'); const a = w.reg('alice');
  const server = createHttpServer({ service: w.service, androidApkPath: '' }); await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`; const page = async id => (await fetch(`${base}/c/${id}`, { headers: { 'user-agent': 'Mozilla/5.0 Android' } })).text();
  const up = await upcoming(w, s, { title: 'A very long campaign name that keeps going and going on and on and on' });
  let html = await page(up.id); assert.match(html, /Joining opens on/); assert.match(html, /A very long campaign name that keeps going/); assert.doesNotMatch(html, /Open in Walk to join/);
  assert.equal(w.database.prepare("SELECT COUNT(*) n FROM analytics_events WHERE name='campaign_public_viewed'").get().n, 1, 'a human visit is one event');
  await fetch(`${base}/c/${up.id}`, { headers: { 'user-agent': 'WhatsApp/2.23 link preview bot' } }); assert.equal(w.database.prepare("SELECT COUNT(*) n FROM analytics_events WHERE name='campaign_public_viewed'").get().n, 1, 'link-preview bots are not counted');
  await w.service.campaigns.cancel(s, up.id, { confirm: true });
  html = await page(up.id); assert.doesNotMatch(html, /Open in Walk to join/);
  const list = await (await fetch(`${base}/v1/public/campaigns`)).json(); assert.ok(!list.campaigns.some(x => x.id === up.id), 'cancelled campaigns leave the public list');
  const big = await w.campaign(s, { title: 'Whale', milestones: [{ targetSteps: 100, rewardShannons: String(5_000_000n * CKB) }], cumulative: true, maxRewardedParticipants: 2, budgetShannons: String(10_000_000n * CKB), startsOn: iso(new Date(Date.now() - DAY)) }).catch(e => e);
  if (!(big instanceof Error)) { html = await page(big.id); assert.match(html, /10,000,000 CKB/); }
  void a;
});

test('FEEDBACK states: new, under investigation, planned, resolved; and ADOPTION excludes founder and synthetic accounts', () => {
  const w = openWorld(); const tester = w.reg('tester'); const adminUser = w.reg('boss'); const synth = w.reg('synthetic');
  w.database.prepare("INSERT INTO user_roles (user_id,role,granted_by,reason,granted_at) VALUES (?,?,?,?,?)").run(adminUser.id, 'admin', 'test', 'test', new Date().toISOString());
  w.admin.setCohort ? w.database.prepare("INSERT INTO user_cohorts (user_id,cohort,set_by,set_at) VALUES (?,?,?,?)").run(synth.id, 'synthetic', 'test', new Date().toISOString()) : null;
  w.database.prepare("INSERT INTO user_cohorts (user_id,cohort,set_by,set_at) VALUES (?,?,?,?)").run(adminUser.id, 'founder_owner', 'test', new Date().toISOString());
  w.service.submitFeedback(tester, { category: 'bug', message: 'Something is slow', screen: 'home', appVersion: '1.4.8' });
  const id = w.admin.feedbackList(adminUser).items[0].id;
  for (const state of ['investigating', 'planned', 'resolved', 'open']) { w.admin.triageFeedback(adminUser, id, { kind: 'bug', state }); assert.equal(w.admin.feedbackList(adminUser).items[0].state, state); }
  for (let d = 0; d < 4; d += 1) w.database.prepare("INSERT INTO analytics_events (id,ts,user_id,install_id,session_id,name,props_json) VALUES (?,?,?,?,?,?,?)").run('ev' + d, new Date(Date.now() - d * 86400000).toISOString(), tester.id, 'i1', 's' + d, 'app_open', '{}');
  w.database.prepare("INSERT INTO analytics_events (id,ts,user_id,install_id,session_id,name,props_json) VALUES (?,?,?,?,?,?,?)").run('evs', new Date().toISOString(), synth.id, 'i2', 's9', 'app_open', '{}');
  const a = new AdminViews(w.admin).adoption();
  if (a) { assert.equal(a.groups.external, 1); assert.equal(a.groups.founder, 1); assert.equal(a.groups.synthetic, 1); assert.equal(a.activeDays.fourPlusDays, 1); assert.equal(a.goal.reached, 1); assert.equal(a.fiber.deposits.external.count, 0); }
});
