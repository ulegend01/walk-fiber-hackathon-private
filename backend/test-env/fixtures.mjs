// Synthetic campaign fixtures for the isolated test environment. Every account and campaign here is fake, labelled FIXTURE,
// lives only in the database it is given, and is settled by MockFiber. Nothing here is evidence of real Fiber settlement.

export const FIXTURE_PASSWORD = 'fixture-password-1';
const DAY = 86400000;

export async function seedFixtures({ service, database, clock, fiber }) {
  const out = { accounts: [], campaigns: [] };
  const real = new Date();
  const iso = d => d.toISOString().slice(0, 10);
  let base = null; // the 'present' of the current phase; people join 3 hours before it so their activity qualifies
  const at = date => { base = date; clock.value = date; };
  const join = (walker, id) => { const back = new Date((base ?? new Date()).getTime() - 3 * 3600000); clock.value = back; service.joinChallenge(walker, id); clock.value = base; };
  const sponsors = [];
  const nextSponsor = () => {
    const i = sponsors.length + 1;
    const s = service.register({ email: `fixture-sponsor-${i}@fixtures.invalid`, password: FIXTURE_PASSWORD, displayName: `FIXTURE Sponsor ${i}`, handle: `fx_sponsor_${i}` });
    // Fixture-only shortcut (a separate database): the real provisioning command allows exactly one sponsor, which this does not touch.
    database.prepare("UPDATE users SET role='sponsor' WHERE id=?").run(s.user.id);
    database.prepare("INSERT INTO sponsor_grants (user_id,network,budget_cap_shannons,granted_at) VALUES (?,'testnet','200000000',?)").run(s.user.id, (clock.value ?? real).toISOString());
    const user = service.authenticate(s.token); service.wallet.grantAccess(user.id, 'fixture');
    sponsors.push(user); out.accounts.push({ email: `fixture-sponsor-${i}@fixtures.invalid`, role: 'sponsor' });
    return user;
  };
  const walkers = Array.from({ length: 6 }, (_, i) => {
    const s = service.register({ email: `fixture-walker-${i + 1}@fixtures.invalid`, password: FIXTURE_PASSWORD, displayName: `FIXTURE Walker ${i + 1}`, handle: `fx_walker_${i + 1}` });
    const user = service.authenticate(s.token); service.wallet.grantAccess(user.id, 'fixture');
    out.accounts.push({ email: `fixture-walker-${i + 1}@fixtures.invalid`, role: 'walker' });
    return user;
  });
  const policy = { mode: 'human-review-v1', challengeIds: new Set(), participantIds: new Set(walkers.map(w => w.id)), reviewerIds: new Set() };
  service.demoPolicy = policy;
  let rec = 0;
  const evidence = (walker, challengeId, steps, minutesAgo) => {
    rec += 1;
    const now = clock.value ?? new Date();
    let end = new Date(now.getTime() - minutesAgo * 60000); let start = new Date(end.getTime() - 18 * 60000);
    // Reviewed intervals may not cross local midnight; shortly after 00:00 UTC move the window to just before midnight.
    if (start.toISOString().slice(0, 10) !== end.toISOString().slice(0, 10)) { end = new Date(Date.parse(end.toISOString().slice(0, 10) + 'T00:00:00Z') - 60000); start = new Date(end.getTime() - 18 * 60000); }
    const nonce = service.issueTestnetDemoActivityNonce(walker, challengeId).nonce;
    return service.submitTestnetDemoActivity(walker, challengeId, { nonce, timezone: 'UTC', deviceId: `fixture-install-${walker.id.slice(-6)}`, records: [{ recordId: `fx-rec-${rec}`, dataOrigin: 'com.android.healthconnect.phone.fixture', recordingMethod: 2, startTime: start.toISOString(), endTime: end.toISOString(), count: steps }] });
  };
  const approve = (sponsor, ev) => service.reviewTestnetDemoActivity(sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true });
  const reject = (sponsor, ev) => service.reviewTestnetDemoActivity(sponsor, ev.id, { decision: 'reject', reviewedOnDevice: true, acknowledgedFlags: true, note: 'Fixture rejection: the steps look manually added' });
  const make = async (sponsor, label, input) => {
    const c = await service.createSponsoredChallenge(sponsor, { description: `FIXTURE: ${label}. Synthetic data, not a real campaign.`, ...input });
    await service.verifyChallengeFunding(sponsor, c.id);
    policy.challengeIds.add(c.id); policy.reviewerIds.add(sponsor.id);
    out.campaigns.push({ id: c.id, title: input.title, fixture: label });
    return c;
  };
  const ms = (list) => list.map(([t, r]) => ({ targetSteps: t, rewardShannons: r }));
  const D = n => iso(new Date(real.getTime() + n * DAY));
  const ONE = '100000000'; const TWO = '200000000';

  // ---- Phase A: campaigns that have already ended (clock in the past) ----
  at(new Date(real.getTime() - 10 * DAY + 4 * 3600000)); // +4h so joining 3h earlier never falls on the previous UTC day
  const sA = nextSponsor();
  const ended = await make(sA, 'ended, refundable unused funding', { title: 'FIXTURE Ended: refundable', startsOn: iso(new Date(real.getTime() - 10 * DAY)), endsOn: iso(new Date(real.getTime() - 9 * DAY)), targetSteps: 300, cumulative: true, milestones: ms([[100, '10000000'], [200, '20000000'], [300, '30000000']]), maxRewardedParticipants: 3, budgetShannons: TWO, claimDeadline: iso(new Date(real.getTime() - 8 * DAY)) });
  join(walkers[0], ended.id); join(walkers[1], ended.id);
  approve(sA, evidence(walkers[0], ended.id, 320, 30)); approve(sA, evidence(walkers[1], ended.id, 130, 90));
  await service.wallet.claimMilestones(walkers[0], ended.id);
  at(new Date(real.getTime()));
  await service.wallet.closeCampaign(sA, ended.id);
  out.campaigns[out.campaigns.length - 1].state = 'closed; walker 1 claimed all, walker 2 never claimed (expired), remainder refundable';

  // ---- Phase B: live campaigns ----
  at(null);
  const sB = nextSponsor();
  const fixed = await make(sB, 'fixed reward, partly filled', { title: 'FIXTURE Fixed reward (1 of 3 places taken)', startsOn: D(-1), endsOn: D(6), targetSteps: 300, rewardPerUser: '30000000', maxRewardedParticipants: 3, budgetShannons: ONE, claimDeadline: D(13) });
  join(walkers[0], fixed.id);
  const sB2 = nextSponsor();
  const cum = await make(sB2, 'cumulative milestones, mixed participants', { title: 'FIXTURE Milestones cumulative', startsOn: D(-1), endsOn: D(6), targetSteps: 300, cumulative: true, milestones: ms([[100, '10000000'], [200, '20000000'], [300, '30000000']]), maxRewardedParticipants: 3, budgetShannons: TWO, claimDeadline: D(13) });
  for (const i of [0, 1, 2]) join(walkers[i], cum.id);
  approve(sB2, evidence(walkers[0], cum.id, 230, 120));           // reached 2 milestones, claimable
  const pendingEv = evidence(walkers[1], cum.id, 120, 60);        // evidence awaiting review
  // walker 3: joined, no activity
  const sC = nextSponsor();
  const hi = await make(sC, 'highest-only milestones', { title: 'FIXTURE Milestones highest only', startsOn: D(-1), endsOn: D(6), targetSteps: 300, cumulative: false, milestones: ms([[100, '10000000'], [200, '20000000'], [300, '30000000']]), maxRewardedParticipants: 3, budgetShannons: ONE, claimDeadline: D(13) });
  join(walkers[3], hi.id);
  approve(sC, evidence(walkers[3], hi.id, 210, 150));
  const sC2 = nextSponsor();
  const full = await make(sC2, 'all guaranteed places reserved', { title: 'FIXTURE Full (places reserved)', startsOn: D(-1), endsOn: D(6), targetSteps: 200, rewardPerUser: '50000000', maxRewardedParticipants: 2, budgetShannons: ONE, claimDeadline: D(13) });
  join(walkers[4], full.id); join(walkers[5], full.id);
  const sD = nextSponsor();
  const rej = await make(sD, 'rejected evidence', { title: 'FIXTURE Rejected evidence', startsOn: D(-1), endsOn: D(6), targetSteps: 150, rewardPerUser: '40000000', maxRewardedParticipants: 2, budgetShannons: ONE, claimDeadline: D(13) });
  join(walkers[2], rej.id);
  reject(sD, evidence(walkers[2], rej.id, 150, 45));
  const sD2 = nextSponsor();
  const claimed = await make(sD2, 'approved and claimed reward', { title: 'FIXTURE Claimed reward', startsOn: D(-1), endsOn: D(6), targetSteps: 100, rewardPerUser: '40000000', maxRewardedParticipants: 2, budgetShannons: ONE, claimDeadline: D(13) });
  join(walkers[4], claimed.id);
  approve(sD2, evidence(walkers[4], claimed.id, 110, 75));
  await service.wallet.claimToWallet(walkers[4], claimed.id);
  const sE = nextSponsor(); fiber.autoPay = false;
  const pend = await service.createSponsoredChallenge(sE, { title: 'FIXTURE Pending funding', description: 'FIXTURE: created, invoice not yet paid. Synthetic.', startsOn: D(1), endsOn: D(7), targetSteps: 500, rewardPerUser: '50000000', maxRewardedParticipants: 2, budgetShannons: ONE });
  fiber.autoPay = true;
  out.campaigns.push({ id: pend.id, title: 'FIXTURE Pending funding', fixture: 'created, awaiting payment (cancel/resume flow)' });
  out.pendingEvidenceId = pendingEv.id;
  return out;
}
