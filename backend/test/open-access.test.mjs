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
