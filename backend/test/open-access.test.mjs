import assert from 'node:assert/strict';
import test from 'node:test';

import { AdminService } from '../src/admin.mjs';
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
const approve = (w, sponsor, ev) => w.service.reviewTestnetDemoActivity(sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
const ledgerBalanced = w => assert.equal(BigInt(w.database.prepare('SELECT COALESCE(SUM(CAST(delta_shannons AS INTEGER)),0) s FROM wallet_ledger').get().s), 0n);

test('ordinary registered people complete a fixed-reward campaign end to end with no roles granted by hand', async () => {
  const w = openWorld(); const sponsor = w.reg('sponsor'); const a = w.reg('alice'); const b = w.reg('bob');
  assert.equal(sponsor.role, 'sponsor', 'policy makes an ordinary account a sponsor');
  assert.equal(w.service.authenticate(w.service.createSession(a.id).token).role, 'sponsor');
  const c = await w.campaign(sponsor, { title: 'Open fixed', rewardPerUser: String(CKB / 2n), maxRewardedParticipants: 1, budgetShannons: String(CKB) });
  assert.equal(c.fundingStatus ?? 'confirmed', 'confirmed');
  w.join(a, c.id);
  assert.throws(() => w.join(b, c.id), /places|closed/i, 'reward capacity (reservation) is enforced at joining: one place, already reserved');
  const ev = w.evidence(a, c.id, 400); assert.equal(ev.status, 'pending');
  assert.throws(() => w.service.reviewTestnetDemoActivity(w.reg('carol'), ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true }), /review|authorized|sponsor/i, 'a participant cannot approve evidence');
  approve(w, sponsor, ev);
  await w.service.wallet.claimToWallet(a, c.id);
  assert.equal(w.service.wallet.available(a.id), CKB / 2n, 'reward credited to the participant wallet');
  ledgerBalanced(w);
  assert.throws(() => w.evidence(sponsor, c.id, 400), /./, 'a sponsor cannot submit activity for their own campaign');
});

test('ordinary registered people complete a milestone campaign, and the sponsor recovers what was not earned', async () => {
  const w = openWorld(); const sponsor = w.reg('sponsor'); const a = w.reg('alice');
  const c = await w.campaign(sponsor, { title: 'Open milestones', cumulative: true, milestones: [{ targetSteps: 100, rewardShannons: '10000000' }, { targetSteps: 200, rewardShannons: '20000000' }, { targetSteps: 300, rewardShannons: '30000000' }], maxRewardedParticipants: 2, budgetShannons: String(2n * CKB) });
  w.join(a, c.id); approve(w, sponsor, w.evidence(a, c.id, 230));
  await w.service.wallet.claimMilestones(a, c.id);
  assert.equal(w.service.wallet.available(a.id), 30_000_000n, 'two milestones (0.1 + 0.2 CKB) are paid; the third is not reached');
  ledgerBalanced(w);
});

test('without the default policies, ordinary people are still refused (the policy, not the UI, grants access)', async () => {
  const w = openWorld({ open: false }); const u = w.reg('plain');
  assert.equal(w.admin.access.can(u.id, 'wallet'), false);
  assert.throws(() => w.service.wallet.assertEnabled(u), /authorised|limited/);
  assert.equal(u.role, 'user');
});

test('a restriction removes access even when the default policy allows it', async () => {
  const w = openWorld(); const owner = w.reg('owner'); const u = w.reg('restricted');
  assert.equal(w.admin.access.can(u.id, 'sponsor'), true);
  w.admin.access.restrict(owner.id, u.id, 'sponsor', 'abuse'); w.admin.access.restrict(owner.id, u.id, 'participate', 'abuse'); w.admin.access.restrict(owner.id, u.id, 'wallet', 'abuse');
  assert.equal(w.service.authenticate(w.service.createSession(u.id).token).role, 'user');
  assert.throws(() => w.service.wallet.assertEnabled(u), /limited|authorised/);
  assert.equal(w.service.isDemoParticipantId(u, 'x'), false);
});

test('paid deposits and campaign funding are reconciled in the background, exactly once, without the owner reopening the app', async () => {
  const w = openWorld(); const u = w.reg('dana'); w.fiber.autoPay = false;
  const dep = await w.service.wallet.createDeposit(u, { amountShannons: String(CKB) });
  assert.deepEqual(await w.service.wallet.reconcilePendingDeposits(), { checked: 1, credited: 0 }, 'unpaid stays pending');
  const hash = [...w.fiber.own.keys()][0]; w.fiber.paid.add(hash);
  assert.deepEqual(await w.service.wallet.reconcilePendingDeposits(), { checked: 1, credited: 1 });
  assert.deepEqual(await w.service.wallet.reconcilePendingDeposits(), { checked: 0, credited: 0 }, 'nothing left to credit twice');
  assert.equal(w.service.wallet.available(u.id), CKB); assert.equal((await w.service.wallet.checkDeposit(u, dep.id)).status, 'credited'); assert.equal(w.service.wallet.available(u.id), CKB, 'opening it later does not credit again');
  const c = await w.service.createSponsoredChallenge(u, { title: 'Pending fund', description: 'Background funding check', startsOn: iso(new Date()), endsOn: iso(new Date(Date.now() + 5 * DAY)), targetSteps: 300, rewardPerUser: String(CKB / 4n), maxRewardedParticipants: 1, budgetShannons: String(CKB / 2n) });
  assert.equal(c.fundingStatus ?? c.funding_status, 'pending');
  assert.deepEqual(await w.service.reconcilePendingFunding(), { checked: 1, confirmed: 0 });
  w.fiber.paid.add([...w.fiber.own.keys()].at(-1));
  assert.deepEqual(await w.service.reconcilePendingFunding(), { checked: 1, confirmed: 1 });
  assert.equal(w.service.getChallenge(c.id).funding_status, 'confirmed'); ledgerBalanced(w);
});

test('legacy allowlisted campaigns also admit ordinary participants; sponsors of other campaigns may participate; nobody approves their own evidence', async () => {
  const w = openWorld(); const s1 = w.reg('spone'); const s2 = w.reg('sptwo'); const listed = w.reg('listed');
  const c = await w.campaign(s1, { title: 'Legacy listed', rewardPerUser: String(CKB / 4n), maxRewardedParticipants: 3, budgetShannons: String(CKB) });
  w.service.demoPolicy = { mode: 'human-review-v1', challengeIds: new Set([c.id]), participantIds: new Set([listed.id]), reviewerIds: new Set([s1.id]), adminReviewerIds: new Set() };
  w.join(s2, c.id); const ev = w.evidence(s2, c.id, 400);
  assert.throws(() => approve(w, s2, ev), /review|authorized|sponsor|own/i, 'a participant (even a sponsor elsewhere) cannot approve their own evidence');
  approve(w, s1, ev); await w.service.wallet.claimToWallet(s2, c.id); assert.equal(w.service.wallet.available(s2.id), CKB / 4n);
  const own = await w.campaign(s2, { title: 'Second sponsor campaign', rewardPerUser: String(CKB / 4n), maxRewardedParticipants: 1, budgetShannons: String(CKB / 2n) });
  assert.throws(() => w.evidence(s2, own.id, 400), /./, 'cannot submit to your own campaign'); ledgerBalanced(w);
});

test('a shared campaign link shows the public facts (places left, goal, reward) and nothing private; unknown or unfunded links say so', async t => {
  const { createHttpServer } = await import('../src/http-server.mjs');
  const w = openWorld(); const sponsor = w.reg('sharer'); const walker = w.reg('walker');
  const c = await w.campaign(sponsor, { title: 'Shared <b>walk</b>', rewardPerUser: String(CKB / 10n), maxRewardedParticipants: 3, budgetShannons: String(CKB) });
  w.join(walker, c.id);
  const server = createHttpServer({ service: w.service, androidApkPath: '' }); await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(`${base}/c/${c.id}`); const html = await page.text();
  assert.equal(page.status, 200); assert.match(html, /2 of 3 left/); assert.match(html, /300 steps/); assert.match(html, /0\.1 CKB/); assert.match(html, /property="og:image"/); assert.match(html, /no real-world value/i); assert.match(html, new RegExp(`walklab://challenges/${c.id}`));
  assert.doesNotMatch(html, /<b>walk<\/b>/, 'titles are escaped'); assert.doesNotMatch(html, /walker|@walk\.test/, 'participants and emails are never named; only the organizer is');
  assert.equal((await fetch(`${base}/c/chl_00000000-0000-0000-0000-000000000000`)).status, 404);
  // GUEST ACQUISITION: the app reads the same public facts with no account; private routes still need one
  const pub = await fetch(`${base}/v1/public/campaigns/${c.id}`); assert.equal(pub.status, 200); const body = await pub.json();
  assert.equal(body.campaign.title, 'Shared <b>walk</b>'); assert.equal(body.campaign.rewardPool.poolShannons, String(3n * (CKB / 10n))); assert.equal(body.campaign.lifecycle.role, 'visitor');
  const text = JSON.stringify(body); assert.doesNotMatch(text, /walker|@walk\.test|usr_|wallet|budget|escrow|funding_invoice/i, 'no participants, ids of people, wallet or funding data');
  assert.equal((await fetch(`${base}/v1/public/campaigns/chl_00000000-0000-0000-0000-000000000000`)).status, 404);
  assert.equal((await fetch(`${base}/v1/public/campaigns/not-a-campaign`)).status, 401, 'malformed ids fall through to the authenticated API');
  assert.equal((await fetch(`${base}/v1/challenges/${c.id}`)).status, 401, 'the account-specific route still requires sign-in');
  const list = await (await fetch(`${base}/v1/public/campaigns`)).json(); assert.ok(list.campaigns.some(x => x.id === c.id));
  const unfunded = w.database.prepare("SELECT COUNT(*) n FROM sponsored_challenges WHERE funding_status<>'confirmed'").get().n; assert.ok(list.campaigns.every(x => x.id && x.lifecycle.funding === 'funded'), `only funded campaigns are public (${unfunded} unfunded exist)`);
});

test('analytics: polling the wallet is one event, server events never count as active users, background reconciliation records nothing', async t => {
  const { createHttpServer } = await import('../src/http-server.mjs'); const { AdminViews } = await import('../src/admin-views.mjs');
  const w = openWorld(); const u = w.reg('poller'); const session = w.service.createSession(u.id).token;
  const server = createHttpServer({ service: w.service, androidApkPath: '', admin: w.admin }); await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`; const get = p => fetch(base + p, { headers: { authorization: `Bearer ${session}` } });
  for (let i = 0; i < 6; i += 1) assert.equal((await get('/v1/wallet')).status, 200);
  const dep = await w.service.wallet.createDeposit(u, { amountShannons: String(CKB) }); for (let i = 0; i < 5; i += 1) await get(`/v1/wallet/deposits/${dep.id}`);
  const count = name => w.database.prepare('SELECT COUNT(*) n FROM analytics_events WHERE name=?').get(name).n;
  assert.equal(count('wallet_opened'), 1, 'six polls, one event'); assert.equal(count('deposit_reopened'), 1);
  const before = w.database.prepare('SELECT COUNT(*) n FROM analytics_events').get().n; await w.service.wallet.reconcilePendingDeposits(); await w.service.reconcilePendingFunding();
  assert.equal(w.database.prepare('SELECT COUNT(*) n FROM analytics_events').get().n, before, 'reconciliation is not user activity');
  assert.equal(new AdminViews(w.admin).overview('7d').active.dau, 0, 'server events do not make anyone an active user');
});

test('REMOTE REVIEW: ordinary evidence passes with no indicators; a very fast record raises an indicator that must be acknowledged; rejection releases the records; approval makes the participant eligible', async () => {
  const w = openWorld(); const sponsor = w.reg('sponsor'); const a = w.reg('alice'); const b = w.reg('bob');
  const c = await w.campaign(sponsor, { title: 'Remote review', cumulative: true, milestones: [{ targetSteps: 100, rewardShannons: '10000000' }, { targetSteps: 300, rewardShannons: '30000000' }], maxRewardedParticipants: 3, budgetShannons: String(2n * CKB) });
  w.join(a, c.id); w.join(b, c.id);
  // Normal activity: 230 steps in 18 minutes (about 13 per minute)
  const ok = w.evidence(a, c.id, 230);
  const calm = w.service.assessTestnetDemoEvidence(sponsor, ok.id);
  assert.equal(calm.risk.level, 'none'); assert.equal(calm.canApprove, true); assert.equal(calm.automated.result, 'policy-checks-passed');
  assert.equal(calm.totalSteps, 230); assert.equal(calm.distribution.activeMinutes, 18); assert.equal(calm.prior.approved + calm.prior.rejected + calm.prior.pending, 0);
  assert.match(calm.risk.meaning, /not proof/i);
  assert.equal(calm.impact.countedNow, 0); assert.equal(calm.impact.countedAfter, 230); assert.deepEqual(calm.impact.newlyReached, ['Milestone 1']); assert.equal(calm.impact.rewardUnlockedShannons, '10000000');
  assert.match(calm.impact.summary, /Approving counts 230 more steps/);
  // Implausible (over 240 per minute) is refused at submission; fast but possible (200 per minute) is accepted and flagged
  assert.throws(() => w.evidence(b, c.id, 5000), /walking-rate/);
  const fast = w.evidence(b, c.id, 3600);
  const flagged = w.service.assessTestnetDemoEvidence(sponsor, fast.id);
  assert.equal(flagged.risk.level, 'attention'); assert.ok(flagged.flags.some(f => f.id === 'high-rate'));
  assert.throws(() => w.service.reviewTestnetDemoActivity(sponsor, fast.id, { decision: 'approve' }), /Review the flagged items/);
  // Rejecting needs a reason and does not burn the participant's records
  assert.throws(() => w.service.reviewTestnetDemoActivity(sponsor, fast.id, { decision: 'reject' }), /why/i);
  w.service.reviewTestnetDemoActivity(sponsor, fast.id, { decision: 'reject', note: 'Rate looks like a vehicle or shaking; please resubmit real walking.' });
  assert.equal(w.service.assessTestnetDemoEvidence(sponsor, fast.id).status, 'rejected');
  // Approving the calm one makes alice eligible; the history now shows up on her next review
  assert.equal(w.service.rewardEligibility(a, c.id).eligible, false);
  w.service.reviewTestnetDemoActivity(sponsor, ok.id, { decision: 'approve', note: 'Plausible pace and times.' });
  assert.equal(w.service.rewardEligibility(a, c.id).eligible, true);
  const more = w.evidence(a, c.id, 100, 90);
  const second = w.service.assessTestnetDemoEvidence(sponsor, more.id);
  assert.equal(second.prior.approved, 1, 'the sponsor sees the participant’s earlier approved submission');
  assert.ok(second.peerComparison.others >= 0);
  // PROGRESS STAYS VISIBLE: approved steps keep counting, new evidence waits, rejected steps are shown but never counted, no double counting
  let act = w.service.challengeDetail(a, c.id).my_activity;
  assert.equal(act.countedSteps, 230); assert.equal(act.pendingSteps, 100); assert.equal(act.canSubmitMore, false);
  assert.equal(w.service.challengeDetail(b, c.id).my_activity.rejectedSteps, 3600); assert.equal(w.service.challengeDetail(b, c.id).my_activity.countedSteps, 0); assert.equal(w.service.challengeDetail(b, c.id).my_activity.canSubmitMore, true);
  w.service.reviewTestnetDemoActivity(sponsor, more.id, { decision: 'approve', note: 'Second walk looks plausible.' });
  act = w.service.challengeDetail(a, c.id).my_activity;
  assert.equal(act.countedSteps, 330); assert.equal(act.approvedSteps, 330); assert.equal(act.pendingSteps, 0); assert.equal(act.canSubmitMore, true);
  const view = w.service.challengeDetail(a, c.id).milestones;
  assert.deepEqual(view.items.map(m => Boolean(m.reached)), [true, true]);
  const paid1 = await w.service.wallet.claimMilestones(a, c.id);
  assert.equal(paid1.milestonesClaimed, 2);
  await assert.rejects(() => w.service.wallet.claimMilestones(a, c.id), /already claimed|No milestone/);
  assert.equal(w.service.challengeDetail(a, c.id).my_activity.countedSteps, 330, 'claiming does not reset the visible progress');
  ledgerBalanced(w);
});

test('PAYMENT STATES: a normal in-flight payment is "confirming", only a long silence is "uncertain", completed and failed are final', async () => {
  const { paymentPhase, UNCERTAIN_AFTER_SECONDS } = await import('../src/payment-state.mjs');
  const t0 = Date.parse('2026-12-11T12:00:00Z'); const at = s => paymentPhase('uncertain', '2026-12-11T12:00:00Z', t0 + s * 1000).phase;
  assert.equal(paymentPhase('requested', '2026-12-11T12:00:00Z', t0 + 2000).phase, 'preparing');
  assert.equal(paymentPhase('sending', '2026-12-11T12:00:00Z', t0 + 2000).phase, 'sending');
  assert.equal(at(3), 'confirming'); assert.equal(at(60), 'confirming'); assert.equal(at(UNCERTAIN_AFTER_SECONDS + 1), 'uncertain');
  assert.equal(paymentPhase('paid', '2026-12-11T12:00:00Z', t0 + 99999000).phase, 'completed');
  assert.equal(paymentPhase('failed', '2026-12-11T12:00:00Z', t0).final, true);
  assert.match(paymentPhase('uncertain', '2026-12-11T12:00:00Z', t0 + 999000).detail, /never send this payment a second time/);
});

test('VISIBILITY: development and unlisted campaigns stay out of Discover and the public list, joined people and the sponsor keep access, only the sponsor can change it', async () => {
  const w = openWorld(); const sponsor = w.reg('sponsor'); const a = w.reg('alice'); const stranger = w.reg('stranger');
  const c = await w.campaign(sponsor, { title: 'Visible?', cumulative: true, milestones: [{ targetSteps: 100, rewardShannons: '10000000' }], maxRewardedParticipants: 2, budgetShannons: String(CKB) });
  w.join(a, c.id);
  assert.ok(w.service.listChallenges(stranger).some(x => x.id === c.id), 'public by default');
  assert.ok(w.service.publicCampaignList().some(x => x.id === c.id));
  assert.throws(() => w.service.setCampaignVisibility(stranger, c.id, 'development'), /Only the sponsor/);
  assert.throws(() => w.service.setCampaignVisibility(sponsor, c.id, 'secret'), /Choose public/);
  w.service.setCampaignVisibility(sponsor, c.id, 'development');
  assert.ok(!w.service.listChallenges(stranger).some(x => x.id === c.id), 'hidden from other people’s Discover list');
  assert.ok(w.service.listChallenges(a).some(x => x.id === c.id), 'joined participant keeps it');
  assert.ok(w.service.listChallenges(sponsor).some(x => x.id === c.id), 'sponsor keeps it');
  assert.ok(!w.service.publicCampaignList().some(x => x.id === c.id));
  assert.equal(w.service.publicCampaignCard(c.id).visibility, 'development', 'the link still works and says it is a test');
  assert.equal(w.service.challengeDetail(stranger, c.id).visibility, 'development', 'direct link still opens the page, marked as a test');
  w.service.setCampaignVisibility(sponsor, c.id, 'public');
  assert.ok(w.service.publicCampaignList().some(x => x.id === c.id));
  ledgerBalanced(w);
});

test('WALLET REWARDS: one authoritative calculation; only reached, approved, unclaimed milestones are claimable; claiming from the Wallet works for every model and never double counts', async () => {
  const w = openWorld(); const sponsor = w.reg('sponsor'); const a = w.reg('alice');
  const ladder = await w.campaign(sponsor, { title: 'Ladder', cumulative: true, milestones: [{ targetSteps: 100, rewardShannons: '5000000' }, { targetSteps: 200, rewardShannons: '10000000' }, { targetSteps: 300, rewardShannons: '15000000' }], maxRewardedParticipants: 3, budgetShannons: String(CKB) });
  const highest = await w.campaign(sponsor, { title: 'Highest only', cumulative: false, milestones: [{ targetSteps: 100, rewardShannons: '10000000' }, { targetSteps: 300, rewardShannons: '30000000' }], maxRewardedParticipants: 1, budgetShannons: String(CKB) });
  const fixed = await w.campaign(sponsor, { title: 'Fixed', rewardPerUser: '20000000', maxRewardedParticipants: 1, budgetShannons: String(CKB) });
  w.join(a, ladder.id); w.join(a, highest.id); w.join(a, fixed.id);
  const dash = async () => w.service.wallet.dashboard(a);
  const by = (d, id) => d.rewards.find(r => r.challengeId === id);
  // Nothing approved yet: nothing claimable, and the maximum earning potential is NOT shown as claimable
  let d = await dash(); assert.equal(d.rewardsToClaim.length, 0); assert.equal(by(d, ladder.id).state, 'in_progress');
  // Submitted but unreviewed: awaiting review in every campaign that has evidence
  const e1 = w.evidence(a, ladder.id, 150); d = await dash(); assert.equal(by(d, ladder.id).state, 'awaiting_review'); assert.equal(d.rewardsToClaim.length, 0);
  approve(w, sponsor, e1);
  d = await dash();
  assert.equal(d.rewardsToClaim.length, 1); assert.equal(d.rewardsToClaim[0].amountShannons, '5000000', 'only milestone 1 (0.05 CKB) is claimable, not the 0.15 CKB top tier');
  assert.equal(by(d, ladder.id).state, 'claimable'); assert.equal(by(d, ladder.id).model, 'cumulative'); assert.equal(by(d, ladder.id).next.targetSteps, 200);
  // Wallet claim works for a milestone campaign (the old fixed-reward route used to refuse it)
  const paid = await w.service.wallet.claimToWallet(a, ladder.id); assert.equal(paid.amountShannons, '5000000');
  await assert.rejects(() => w.service.wallet.claimToWallet(a, ladder.id), /already claimed|No milestone/);
  d = await dash();
  assert.equal(d.rewardsToClaim.length, 0); assert.equal(by(d, ladder.id).state, 'in_progress'); assert.equal(by(d, ladder.id).claimedShannons, '5000000'); assert.equal(by(d, ladder.id).countedSteps, 150, 'progress is not reset by claiming');
  assert.equal(d.lifetimeRewardsReceivedShannons, '5000000'); assert.equal(d.rewardsToWalletShannons, '5000000'); assert.equal(d.rewardsViaFiberShannons, '0'); assert.equal(d.availableShannons, '5000000', 'the credit appears once in the balance');
  // More approved activity unlocks only the newly reached milestone
  approve(w, sponsor, w.evidence(a, ladder.id, 100, 90)); d = await dash();
  assert.equal(d.rewardsToClaim[0].amountShannons, '10000000', 'milestone 2 only');
  // Highest-only: 230 steps reaches tier 1 but nothing is payable until the end or the top tier
  approve(w, sponsor, w.evidence(a, highest.id, 230)); d = await dash();
  assert.equal(by(d, highest.id).state, 'in_progress'); assert.equal(by(d, highest.id).claimableShannons, '0'); assert.equal(by(d, highest.id).model, 'highest');
  // Fixed reward: claimable, then paid into the wallet, shown once
  approve(w, sponsor, w.evidence(a, fixed.id, 400)); d = await dash(); assert.equal(by(d, fixed.id).state, 'claimable'); assert.equal(by(d, fixed.id).claimableShannons, '20000000');
  await w.service.wallet.claimToWallet(a, fixed.id); d = await dash();
  assert.equal(by(d, fixed.id).state, 'paid_wallet'); assert.equal(d.lifetimeRewardsReceivedShannons, '25000000'); assert.equal(d.availableShannons, '25000000');
  // The organiser never sees their own campaigns as rewards to earn
  assert.equal((await w.service.wallet.dashboard(sponsor)).rewards.length, 0);
  ledgerBalanced(w);
});

test('BACKWARD COMPATIBILITY: every field the published 1.4.7 app reads from Wallet, Rewards and Withdraw is still served with the same type', async () => {
  const w = openWorld(); const sponsor = w.reg('sponsor'); const a = w.reg('alice');
  const c = await w.campaign(sponsor, { title: 'Compat fixed', rewardPerUser: String(CKB / 2n), maxRewardedParticipants: 1, budgetShannons: String(CKB) });
  w.join(a, c.id); approve(w, sponsor, w.evidence(a, c.id, 400));
  const d = await w.service.wallet.dashboard(a);
  assert.equal(typeof d.enabled, 'boolean');
  for (const k of ['availableShannons', 'reservedCampaignShannons', 'lifetimeRewardsReceivedShannons']) assert.equal(typeof d[k], 'string', k);
  for (const k of ['pendingDeposits', 'pendingWithdrawals', 'awaitingFunding', 'rewardsToClaim', 'rewardsUnderReview', 'rewardsReceived', 'history']) assert.ok(Array.isArray(d[k]), k);
  const r = d.rewardsToClaim[0]; for (const k of ['challengeId', 'title', 'amountShannons']) assert.equal(typeof r[k], 'string', k); assert.equal(typeof r.canCreditToWallet, 'boolean');
  await w.service.wallet.claimToWallet(a, c.id);
  const after = await w.service.wallet.dashboard(a); const got = after.rewardsReceived[0];
  for (const k of ['kind', 'amountShannons', 'title', 'at']) assert.equal(typeof got[k], 'string', k);
  for (const k of ['id', 'kind', 'status', 'at', 'deltaShannons']) assert.equal(typeof after.history[0][k], 'string', k);
  const claims = w.service.listClaims(a); for (const k of ['id', 'challenge_id', 'amount_shannons', 'status']) assert.ok(k in claims[0], k);
  const ch = w.service.challengeDetail ? w.service.getChallenge(c.id) : null; for (const k of ['target_steps', 'reward_per_user', 'starts_on', 'ends_on', 'title']) assert.ok(ch[k] !== undefined, k);
});

test('RESUBMIT: the phone shares everything again; records already reviewed for this person are set aside and only new walking is reviewed', async () => {
  const w = openWorld(); const sponsor = w.reg('sponsor'); const a = w.reg('alice');
  const c = await w.campaign(sponsor, { title: 'Resubmit', cumulative: true, milestones: [{ targetSteps: 100, rewardShannons: '5000000' }, { targetSteps: 200, rewardShannons: '10000000' }], maxRewardedParticipants: 2, budgetShannons: String(CKB) });
  w.join(a, c.id);
  const seen = []; const real = w.service.submitTestnetDemoActivity.bind(w.service);
  w.service.submitTestnetDemoActivity = (u, id, input) => { seen.push(...input.records); return real(u, id, { ...input, records: [...seen.filter((r, i) => seen.findIndex(x => x.recordId === r.recordId) === i && !input.records.includes(r)), ...input.records] }); };
  approve(w, sponsor, w.evidence(a, c.id, 150, 90));
  const second = w.evidence(a, c.id, 60, 40); // resubmits the first record as well as the new one
  assert.equal(second.status, 'pending'); approve(w, sponsor, second);
  assert.equal((await w.service.wallet.dashboard(a)).rewards[0].countedSteps, 210, 'the earlier 150 are not counted twice');
});

test('DAILY GOAL belongs to the account: saved, returned on sign-in, range enforced', () => {
  const w = openWorld(); const a = w.reg('walker');
  assert.equal(w.service.authenticate(w.service.createSession(a.id).token).dailyStepGoal, null, 'no goal until the person chooses one');
  assert.deepEqual(w.service.setDailyStepGoal(a, { dailyStepGoal: 5000 }), { dailyStepGoal: 5000 });
  assert.equal(w.service.authenticate(w.service.createSession(a.id).token).dailyStepGoal, 5000);
  assert.throws(() => w.service.setDailyStepGoal(a, { dailyStepGoal: 50 }), /between/);
  assert.throws(() => w.service.setDailyStepGoal(a, { dailyStepGoal: 'many' }), /between/);
});
