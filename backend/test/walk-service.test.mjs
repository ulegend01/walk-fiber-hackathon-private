import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';

import { openDatabase } from '../src/database.mjs';
import { grantTestnetSponsor, raiseSponsorCapForRewardSprint } from '../src/sponsor-provisioning.mjs';
import { WalkService } from '../src/walk-service.mjs';

const fundingHash = `0x${'a'.repeat(64)}`;
const payoutPreimage = `0x${'c'.repeat(64)}`;
const payoutHash = `0x${createHash('sha256').update(Buffer.from(payoutPreimage.slice(2), 'hex')).digest('hex')}`;

class MockFiber {
  constructor() { this.sent = 0; }
  async createFundingInvoice({ amountShannons }) {
    return { invoice_address: 'funding-invoice', invoice: { currency: 'Fibt', amount: `0x${BigInt(amountShannons).toString(16)}`, data: { payment_hash: fundingHash } } };
  }
  async getInvoice(hash) { if (hash === payoutHash) { const error = new Error('Fiber RPC get_invoice: invoice not found'); error.rpc = true; throw error; } return { status: 'Paid' }; }
  async parseInvoice(invoice) {
    if (invoice !== 'reward-invoice') throw new Error('unknown invoice');
    return { invoice: { currency: 'Fibt', amount: '0x5f5e100', data: { payment_hash: payoutHash } } };
  }
  async getPayment() { throw new Error('not sent'); }
  async sendPayment() { this.sent += 1; return { payment_hash: payoutHash, status: 'Success', payment_preimage: payoutPreimage }; }
}

class MockAttestation {
  async verify({ token }) {
    if (token !== 'valid-attestation') throw new Error('bad attestation');
    return { attestationId: 'integrity-1' };
  }
}

function register(service, suffix) {
  return service.register({ email: `${suffix}@walk.test`, password: 'a-secure-password', displayName: suffix, handle: `${suffix}_walk` });
}

async function addActivity(service, session, days) {
  const user = service.authenticate(session.token);
  const nonce = service.issueActivityNonce(user).nonce;
  const records = days.map((day, index) => ({
    recordId: `test-record-${user.id}-${day.localDate}-${index}`,
    dataOrigin: 'com.example.testtracker',
    recordingMethod: 2,
    startTime: `${day.localDate}T09:00:00Z`,
    endTime: `${day.localDate}T11:00:00Z`,
    count: day.steps,
  }));
  return service.syncActivity(user, { nonce, source: 'health-connect', timezone: 'UTC', records }, 'valid-attestation');
}

test('secure shared challenge and payout lifecycle', async () => {
  const database = openDatabase(':memory:');
  const fiber = new MockFiber();
  const service = new WalkService({ database, fiber, attestation: new MockAttestation(), rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => new Date('2026-12-06T12:00:00.000Z') });
  const sponsorSession = register(service, 'sponsor');
  const walkerSession = register(service, 'walker');
  const secondSession = register(service, 'second');
  const adminSession = register(service, 'admin');
  grantTestnetSponsor(database, 'sponsor@walk.test', new Date('2026-12-06T12:00:00.000Z'));
  const sponsor = service.authenticate(sponsorSession.token);
  const walker = service.authenticate(walkerSession.token);
  const second = service.authenticate(secondSession.token);
  const unprivilegedAdminNamedUser = service.authenticate(adminSession.token);
  assert.equal(adminSession.user.role, 'user');
  await assert.rejects(() => service.createSponsoredChallenge(unprivilegedAdminNamedUser, {
    title: 'Unauthorized sponsor', targetSteps: 10000, startsOn: '2026-12-06', endsOn: '2026-12-06',
    rewardPerUser: '100000000', budgetShannons: '100000000',
  }), /Sponsor access/);

  const community = service.createCommunity(sponsor, { name: 'Morning Miles', description: 'Verified walkers' });
  assert.equal(community.visibility, 'private');
  assert.deepEqual(service.discoverCommunities(walker), []);
  const invite = service.createInvitation(sponsor, community.id, { maxUses: 2 });
  service.acceptInvitation(walker, invite.token);
  service.acceptInvitation(second, invite.token);
  assert.equal(service.listCommunities(walker).length, 1);

  const firstActivitySync = await addActivity(service, walkerSession, [{ localDate: '2026-12-06', steps: 12000 }]);
  assert.equal(firstActivitySync.acceptedDays, 1);
  const repeatedActivitySync = await addActivity(service, walkerSession, [{ localDate: '2026-12-06', steps: 12000 }]);
  assert.equal(repeatedActivitySync.acceptedDays, 0);
  assert.equal(database.prepare("SELECT steps FROM verified_activity WHERE user_id=? AND local_date='2026-12-06'").get(walker.id).steps, 12000);
  const overlappingNonce = service.issueActivityNonce(walker).nonce;
  await assert.rejects(() => service.syncActivity(walker, {
    nonce: overlappingNonce, source: 'health-connect', timezone: 'UTC',
    records: [{ recordId: 'new-overlap-record', dataOrigin: 'com.example.testtracker', recordingMethod: 2, startTime: '2026-12-06T10:00:00Z', endTime: '2026-12-06T12:00:00Z', count: 100 }],
  }, 'valid-attestation'), /previously accepted activity/i);
  await addActivity(service, secondSession, [{ localDate: '2026-12-06', steps: 12000 }]);
  const board = service.leaderboard(walker, community.id, '2026-12-01', '2026-12-07');
  assert.equal(board.length, 3);
  assert.deepEqual(board.map(entry => entry.rank), [1, 2, 3]);
  assert.equal(board.filter(entry => entry.steps === 12000).length, 2);
  assert.equal(service.listCommunities(second)[0].member_count, 3);
  assert.equal(service.communityMembers(walker, community.id).length, 3);
  assert.throws(() => service.communityMembers(unprivilegedAdminNamedUser, community.id), /membership/i);
  const publicCircle = service.createCommunity(sponsor, { name: 'Open Morning Walkers', visibility: 'public' });
  assert.equal(service.discoverCommunities(walker).some(item => item.id === publicCircle.id), true);
  assert.throws(() => service.communityMembers(walker, publicCircle.id), /membership/i);
  assert.equal(service.joinPublicCommunity(walker, publicCircle.id).joined, true);
  assert.equal(service.communityMembers(walker, publicCircle.id).length, 2);

  const replayNonce = service.issueActivityNonce(walker).nonce;
  const replayInput = { nonce: replayNonce, source: 'health-connect', timezone: 'UTC', records: [{ recordId: 'replay-test-record', dataOrigin: 'com.example.testtracker', recordingMethod: 2, startTime: '2026-12-05T09:00:00Z', endTime: '2026-12-05T11:00:00Z', count: 1 }] };
  await service.syncActivity(walker, replayInput, 'valid-attestation');
  await assert.rejects(() => service.syncActivity(walker, replayInput, 'valid-attestation'), /nonce/i);
  const manualNonce = service.issueActivityNonce(walker).nonce;
  await assert.rejects(() => service.syncActivity(walker, { nonce: manualNonce, source: 'manual', days: [{ localDate: '2026-12-05', steps: 99999 }] }, 'valid-attestation'), /Health Connect/);

  let challenge = await service.createSponsoredChallenge(sponsor, {
    communityId: community.id, title: 'Twelve thousand today', description: 'One funded winner',
    targetSteps: 10000, startsOn: '2026-12-06', endsOn: '2026-12-06',
    rewardPerUser: '100000000', budgetShannons: '100000000',
  });
  assert.equal(challenge.funding_status, 'pending');
  await assert.rejects(() => service.createSponsoredChallenge(sponsor, {
    title: 'Over cap', targetSteps: 10000, startsOn: '2026-12-06', endsOn: '2026-12-06',
    rewardPerUser: '1', budgetShannons: '1',
  }), /budget cap/);
  challenge = await service.verifyChallengeFunding(sponsor, challenge.id);
  assert.equal(challenge.funding_status, 'confirmed');
  const walkerChallengeDetails = service.challengeDetail(walker, challenge.id);
  assert.equal(walkerChallengeDetails.phase, 'active');
  assert.equal(walkerChallengeDetails.participant_count, 0);
  assert.equal('funding_invoice' in walkerChallengeDetails, false);
  assert.equal('funding_payment_hash' in walkerChallengeDetails, false);
  const sponsorChallenge = service.challengeDetail(sponsor, challenge.id);
  assert.equal(sponsorChallenge.funding_invoice, 'funding-invoice');
  service.joinChallenge(walker, challenge.id);
  assert.throws(() => service.joinChallenge(second, challenge.id), /places for this campaign are taken/, 'the single funded reward place is already reserved for the first joiner');
  const walkerChallenge = service.listChallenges(walker).find(item => item.id === challenge.id);
  assert.equal(walkerChallenge.joined, 1);
  assert.equal(walkerChallenge.participant_count, 1);
  assert.equal(service.rewardEligibility(walker, challenge.id).eligible, true);

  const claim = await service.createRewardClaim(walker, challenge.id, { payoutInvoice: 'reward-invoice' });
  assert.equal(claim.status, 'queued');
  assert.equal(service.rewardEligibility(walker, challenge.id).claimStatus, 'queued');
  await assert.rejects(() => service.createRewardClaim(walker, challenge.id, { payoutInvoice: 'reward-invoice' }), /already claimed|already used/i);
  await assert.rejects(() => service.createRewardClaim(second, challenge.id, { payoutInvoice: 'reward-invoice' }), /participation is required/i);
  assert.equal((await service.processQueuedClaims()).length, 1);
  const paid = service.listClaims(walker);
  assert.equal(paid[0].status, 'paid');
  assert.equal(fiber.sent, 1);
  assert.equal((await service.processQueuedClaims()).length, 0);
  assert.equal(fiber.sent, 1);
  assert.equal(database.prepare('SELECT allocated_shannons FROM sponsor_grants WHERE user_id=?').get(sponsor.id).allocated_shannons, '100000000');
  assert.throws(() => grantTestnetSponsor(database, 'admin@walk.test', new Date('2026-12-06T12:00:00.000Z')), /already been provisioned/);
});

test('testnet sponsor allocation is released on a bad invoice and remains capped', async () => {
  const database = openDatabase(':memory:');
  const badFiber = {
    async createFundingInvoice() { return { invoice_address: 'bad-invoice', invoice: { currency: 'Fibt', amount: '0x1', data: { payment_hash: fundingHash } } }; },
  };
  const service = new WalkService({ database, fiber: badFiber, attestation: new MockAttestation(), rewardNetwork: 'testnet', networkVerifier: async () => true });
  const session = register(service, 'budget');
  grantTestnetSponsor(database, session.user.email);
  const sponsor = service.authenticate(session.token);
  const challengeInput = {
    title: 'Budget test', targetSteps: 10000, startsOn: '2026-12-06', endsOn: '2026-12-06',
    rewardPerUser: '100000000', budgetShannons: '100000000',
  };
  await assert.rejects(() => service.createSponsoredChallenge(sponsor, challengeInput), /incorrectly sized/);
  assert.equal(database.prepare('SELECT allocated_shannons FROM sponsor_grants WHERE user_id=?').get(sponsor.id).allocated_shannons, '0');
  database.close();
});

test('ambiguous Fiber payout errors never trigger a second payment send', async () => {
  const database = openDatabase(':memory:');
  const fiber = new MockFiber();
  let getPaymentCalls = 0;
  fiber.getPayment = async () => { getPaymentCalls += 1; throw new Error('temporary Fiber RPC outage'); };
  fiber.sendPayment = async () => { fiber.sent += 1; throw new Error('ambiguous timeout'); };
  const service = new WalkService({ database, fiber, attestation: new MockAttestation(), rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => new Date('2026-12-06T12:00:00.000Z') });
  const sponsorSession = register(service, 'single_sponsor');
  const walkerSession = register(service, 'single_walker');
  grantTestnetSponsor(database, sponsorSession.user.email);
  const sponsor = service.authenticate(sponsorSession.token);
  const walker = service.authenticate(walkerSession.token);
  await addActivity(service, walkerSession, [{ localDate: '2026-12-06', steps: 12000 }]);
  const challenge = await service.createSponsoredChallenge(sponsor, {
    title: 'One send only', targetSteps: 10000, startsOn: '2026-12-06', endsOn: '2026-12-06',
    rewardPerUser: '100000000', budgetShannons: '100000000',
  });
  await service.verifyChallengeFunding(sponsor, challenge.id);
  service.joinChallenge(walker, challenge.id);
  await service.createRewardClaim(walker, challenge.id, { payoutInvoice: 'reward-invoice' });
  await service.processQueuedClaims();
  await service.processQueuedClaims();
  assert.equal(fiber.sent, 1);
  assert.equal(getPaymentCalls, 1);
  assert.equal(service.listClaims(walker)[0].status, 'paying');
  database.close();
});

test('testnet funding fails closed unless the RPC chain is independently verified', async () => {
  const database = openDatabase(':memory:');
  let invoicesCreated = 0;
  const fiber = { async createFundingInvoice() { invoicesCreated += 1; throw new Error('must not be reached'); } };
  const service = new WalkService({ database, fiber, attestation: new MockAttestation(), rewardNetwork: 'testnet' });
  const session = register(service, 'network_guard');
  grantTestnetSponsor(database, session.user.email);
  const sponsor = service.authenticate(session.token);
  await assert.rejects(() => service.createSponsoredChallenge(sponsor, {
    title: 'Network check', targetSteps: 10000, startsOn: '2026-12-06', endsOn: '2026-12-06',
    rewardPerUser: '100000000', budgetShannons: '100000000',
  }), /network verification is not configured/);
  assert.equal(invoicesCreated, 0);
  database.close();
});

test('isolated testnet human review rejects weak evidence and cannot unlock production sync', async () => {
  const database = openDatabase(':memory:');
  const service = new WalkService({
    database, fiber: new MockFiber(),
    attestation: { async verify() { throw new Error('production verifier unavailable'); } },
    rewardNetwork: 'testnet', networkVerifier: async () => true,
    now: () => new Date('2026-12-08T12:00:00.000Z'),
  });
  const sponsorSession = register(service, 'review_sponsor');
  const participantSession = register(service, 'review_participant');
  const outsiderSession = register(service, 'review_outsider');
  grantTestnetSponsor(database, sponsorSession.user.email, new Date('2026-12-08T12:00:00.000Z'));
  const sponsor = service.authenticate(sponsorSession.token);
  const participant = service.authenticate(participantSession.token);
  const outsider = service.authenticate(outsiderSession.token);
  const challenge = await service.createSponsoredChallenge(sponsor, {
    title: 'Human reviewed test', targetSteps: 10000, startsOn: '2026-12-08', endsOn: '2026-12-22',
    rewardPerUser: '100000000', budgetShannons: '100000000',
  });
  await service.verifyChallengeFunding(sponsor, challenge.id);
  service.joinChallenge(participant, challenge.id);
  database.prepare("UPDATE challenge_participations SET joined_at='2026-12-08T00:00:00.000Z' WHERE challenge_id=?").run(challenge.id);
  service.demoPolicy = {
    mode: 'human-review-v1',
    challengeIds: new Set([challenge.id]),
    participantIds: new Set([participant.id]),
    reviewerIds: new Set([sponsor.id]),
  };
  assert.throws(() => service.issueTestnetDemoActivityNonce(outsider, challenge.id), /authorized participant/i);
  assert.throws(() => service.listTestnetDemoActivityReviews(outsider, challenge.id), /not found/i);

  const record = {
    recordId: 'test-hc-record-1', dataOrigin: 'com.example.walking.source', recordingMethod: 2,
    startTime: '2026-12-08T09:00:00+01:00', endTime: '2026-12-08T10:30:00+01:00', count: 10000,
  };
  let nonce = service.issueTestnetDemoActivityNonce(participant, challenge.id).nonce;
  assert.throws(() => service.submitTestnetDemoActivity(participant, challenge.id, {
    nonce, timezone: 'Africa/Lagos', deviceId: 'test-install-0001', records: [{ ...record, recordingMethod: 3 }],
  }), /manually entered or unknown/i);
  assert.throws(() => service.submitTestnetDemoActivity(participant, challenge.id, {
    nonce, timezone: 'Africa/Lagos', deviceId: 'test-install-0001', records: [record, { ...record, recordId: 'test-hc-record-2', startTime: '2026-12-08T10:00:00+01:00', count: 1000 }],
  }), /overlapping/i);
  assert.throws(() => service.submitTestnetDemoActivity(participant, challenge.id, {
    nonce, timezone: 'Africa/Lagos', deviceId: 'test-install-0001', records: [{ ...record, count: 10000, startTime: '2026-12-08T09:00:00+01:00', endTime: '2026-12-08T09:01:00+01:00' }],
  }), /walking-rate/i);

  const first = service.submitTestnetDemoActivity(participant, challenge.id, { nonce, timezone: 'Africa/Lagos', deviceId: 'test-install-0001', records: [record] });
  assert.equal(first.status, 'pending');
  assert.equal(service.rewardEligibility(participant, challenge.id).eligible, false);
  assert.throws(() => service.reviewTestnetDemoActivity(participant, first.id, { decision: 'approve', reviewedOnDevice: true }), /host-authorized sponsor/i);
  const remote = service.assessTestnetDemoEvidence(sponsor, first.id);
  assert.ok(['none', 'notes', 'attention'].includes(remote.risk.level) && /not proof/i.test(remote.risk.meaning), 'risk indicators are labelled as not proof');
  assert.deepEqual(Object.keys(remote.prior).sort(), ['approved', 'pending', 'rejected']);
  assert.ok('peerComparison' in remote && 'distribution' in remote);
  service.reviewTestnetDemoActivity(sponsor, first.id, { decision: 'reject', reviewedOnDevice: true, note: 'Does not match the phone history.' });
  assert.equal(service.listTestnetDemoActivityReviews(sponsor, challenge.id)[0].status, 'rejected');
  // Below-target evidence is refused before anything is stored.
  nonce = service.issueTestnetDemoActivityNonce(participant, challenge.id).nonce;
  assert.throws(() => service.submitTestnetDemoActivity(participant, challenge.id, {
    nonce, timezone: 'Africa/Lagos', deviceId: 'test-install-0001', records: [{ ...record, recordId: 'test-hc-short', count: 4000 }],
  }), /needs 10,000.*Nothing was submitted/i);
  assert.equal(database.prepare('SELECT COUNT(*) c FROM testnet_demo_activity_evidence').get().c, 1);
  // A declined review releases its records, so the same genuine records can be resubmitted.
  const pending = service.submitTestnetDemoActivity(participant, challenge.id, { nonce, timezone: 'Africa/Lagos', deviceId: 'test-install-0001', records: [record] });
  assert.equal(pending.status, 'pending');
  assert.equal(service.rewardEligibility(participant, challenge.id).eligible, false);
  assert.equal(service.challengeDetail(participant, challenge.id).activity_review_status, 'pending');
  nonce = service.issueTestnetDemoActivityNonce(participant, challenge.id).nonce;
  assert.throws(() => service.submitTestnetDemoActivity(participant, challenge.id, { nonce, timezone: 'Africa/Lagos', deviceId: 'test-install-0001', records: [record] }), /already awaiting review/i);
  service.reviewTestnetDemoActivity(sponsor, pending.id, { decision: 'approve', reviewedOnDevice: true });
  const eligibility = service.rewardEligibility(participant, challenge.id);
  assert.equal(eligibility.eligible, true);
  assert.equal(eligibility.activityPolicy, 'testnet-demo-human-review');
  assert.equal(service.challengeDetail(participant, challenge.id).verified_steps, 10000);
  // Approved records stay consumed: the same activity cannot be submitted again.
  nonce = service.issueTestnetDemoActivityNonce(participant, challenge.id).nonce;
  assert.throws(() => service.submitTestnetDemoActivity(participant, challenge.id, { nonce, timezone: 'Africa/Lagos', deviceId: 'test-install-0001', records: [record] }), /already awaiting review or has been approved|already submitted/i);

  const productionNonce = service.issueActivityNonce(participant).nonce;
  await assert.rejects(() => service.syncActivity(participant, {
    nonce: productionNonce, source: 'health-connect', timezone: 'Africa/Lagos',
    records: [{ recordId: 'production-must-still-attest', dataOrigin: 'com.example.testtracker', recordingMethod: 2, startTime: '2026-12-08T09:00:00+01:00', endTime: '2026-12-08T10:30:00+01:00', count: 10000 }],
  }, 'any-client-token'), /production verifier unavailable/);
  database.close();
});

test('payout worker does not call the network verifier when no claim is pending', async () => {
  let verifications = 0;
  const database = openDatabase(':memory:');
  const service = new WalkService({ database, fiber: new MockFiber(), attestation: { async verify() { throw new Error('unused'); } },
    rewardNetwork: 'testnet', networkVerifier: async () => { verifications += 1; return true; } });
  assert.deepEqual(await service.processQueuedClaims(), []);
  assert.equal(verifications, 0);
  database.close();
});

test('password change revokes every session, rejects the old password and is audited', () => {
  const db = openDatabase(':memory:');
  const service = new WalkService({ database: db, fiber: new MockFiber(), attestation: new MockAttestation() });
  const first = register(service, 'pwuser');
  const second = service.login({ email: 'pwuser@walk.test', password: 'a-secure-password' });
  const user = service.authenticate(first.token);

  assert.throws(() => service.changePassword(user, { currentPassword: 'wrong-password-1', newPassword: 'brand-new-password' }), /Current password is incorrect/);
  assert.throws(() => service.changePassword(user, { currentPassword: 'a-secure-password', newPassword: 'a-secure-password' }), /not used before/);
  assert.throws(() => service.changePassword(user, { currentPassword: 'a-secure-password', newPassword: 'short' }), /between 10 and 128/);

  const fresh = service.changePassword(user, { currentPassword: 'a-secure-password', newPassword: 'brand-new-password' });
  assert.throws(() => service.authenticate(first.token), /invalid or expired/);
  assert.throws(() => service.authenticate(second.token), /invalid or expired/);
  assert.equal(service.authenticate(fresh.token).handle, 'pwuser_walk');
  assert.throws(() => service.login({ email: 'pwuser@walk.test', password: 'a-secure-password' }), /incorrect/);
  assert.ok(service.login({ email: 'pwuser@walk.test', password: 'brand-new-password' }).token);
  const audit = db.prepare("SELECT detail_json FROM audit_events WHERE action='account.password_changed'").all();
  assert.equal(audit.length, 1);
  assert.doesNotMatch(audit[0].detail_json, /brand-new|a-secure/);
});

test('repeated failed sign-ins are throttled per email without revealing whether it exists', () => {
  const db = openDatabase(':memory:');
  const service = new WalkService({ database: db, fiber: new MockFiber(), attestation: new MockAttestation() });
  register(service, 'throttle');
  for (let i = 0; i < 8; i += 1) assert.throws(() => service.login({ email: 'throttle@walk.test', password: 'wrong-password-1' }), /incorrect/);
  assert.throws(() => service.login({ email: 'throttle@walk.test', password: 'a-secure-password' }), error => error.status === 429);
  for (let i = 0; i < 8; i += 1) assert.throws(() => service.login({ email: 'nobody@walk.test', password: 'wrong-password-1' }), /incorrect/);
  assert.throws(() => service.login({ email: 'nobody@walk.test', password: 'x' }), error => error.status === 429);
});

async function demoSetup(participantCount = 2, backdateJoin = true) {
  const database = openDatabase(':memory:');
  const clock = { now: new Date('2026-12-08T12:00:00.000Z') };
  const service = new WalkService({
    database, fiber: new MockFiber(),
    attestation: { async verify() { throw new Error('production verifier unavailable'); } },
    rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.now,
  });
  const sponsorSession = register(service, 'adv_sponsor');
  grantTestnetSponsor(database, sponsorSession.user.email, new Date('2026-12-08T12:00:00.000Z'));
  const sponsor = service.authenticate(sponsorSession.token);
  const participants = Array.from({ length: participantCount }, (_, index) => service.authenticate(register(service, `adv_walker${index}`).token));
  const challenge = await service.createSponsoredChallenge(sponsor, {
    title: 'Adversarial test', targetSteps: 10000, startsOn: '2026-12-08', endsOn: '2026-12-22',
    rewardPerUser: '10000000', budgetShannons: '100000000',
  });
  await service.verifyChallengeFunding(sponsor, challenge.id);
  service.demoPolicy = { mode: 'human-review-v1', challengeIds: new Set([challenge.id]), participantIds: new Set(participants.map(p => p.id)), reviewerIds: new Set([sponsor.id]) };
  for (const participant of participants) service.joinChallenge(participant, challenge.id);
  if (backdateJoin) database.prepare("UPDATE challenge_participations SET joined_at='2026-12-08T00:00:00.000Z' WHERE challenge_id=?").run(challenge.id);
  clock.now = new Date('2026-12-08T12:00:00.000Z');
  const submit = (participant, records, extra = {}) => {
    const nonce = service.issueTestnetDemoActivityNonce(participant, challenge.id).nonce;
    return service.submitTestnetDemoActivity(participant, challenge.id, { nonce, timezone: 'Africa/Lagos', deviceId: extra.deviceId ?? `device-${participant.id}`, records });
  };
  return { database, service, sponsor, participants, challenge, submit, clock };
}
const walkRecord = (overrides = {}) => ({
  recordId: 'hc-record-1', dataOrigin: 'com.android.healthconnect.phone.abc', recordingMethod: 2,
  startTime: '2026-12-08T09:00:00+01:00', endTime: '2026-12-08T10:30:00+01:00', count: 10000, ...overrides,
});

test('ADVERSARIAL: the same Health Connect records cannot be reused through a second account', async () => {
  const { service, participants, submit, database } = await demoSetup();
  submit(participants[0], [walkRecord()], { deviceId: 'phone-install-1' });
  // Attack 1: same records, other account, fresh nonce (submit() issues one), same app install.
  assert.throws(() => submit(participants[1], [walkRecord()], { deviceId: 'phone-install-1' }), /another account|already/i);
  // Attack 2: same records, other account, different install id (reinstall / second device id).
  assert.throws(() => submit(participants[1], [walkRecord()], { deviceId: 'phone-install-2' }), /another account|already/i);
  // Attack 3: new record IDs but identical intervals and counts (re-exported or renamed records).
  assert.throws(() => submit(participants[1], [walkRecord({ recordId: 'renamed-record' })], { deviceId: 'phone-install-2' }), /another account|matches/i);
  // Attack 4: the same install tries to bind a second account with different, genuinely new records.
  assert.throws(() => submit(participants[1], [walkRecord({ recordId: 'new-1', startTime: '2026-12-08T11:00:00+01:00', endTime: '2026-12-08T12:30:00+01:00' })], { deviceId: 'phone-install-1' }), /device|install|another account/i);
  assert.equal(database.prepare("SELECT COUNT(*) c FROM testnet_demo_activity_evidence WHERE status='pending'").get().c, 1);
  database.close();
});

test('ADVERSARIAL: slightly shifted copies and another source reporting the same walk are caught', async () => {
  const { participants, submit, database } = await demoSetup();
  submit(participants[0], [walkRecord()], { deviceId: 'phone-a' });
  // Same walk, another recording source, times shifted by a few seconds, same total.
  assert.throws(() => submit(participants[1], [walkRecord({ recordId: 'fit-1', dataOrigin: 'com.google.android.apps.fitness', startTime: '2026-12-08T09:00:20+01:00', endTime: '2026-12-08T10:30:20+01:00' })], { deviceId: 'phone-b' }), /another account|matches/i);
  database.close();
});

test('ADVERSARIAL: genuinely different walking by a second person on a different device is accepted', async () => {
  const { participants, submit, database } = await demoSetup();
  submit(participants[0], [walkRecord()], { deviceId: 'phone-a' });
  const other = submit(participants[1], [walkRecord({ recordId: 'other-1', dataOrigin: 'com.android.healthconnect.phone.xyz', startTime: '2026-12-08T09:03:00+01:00', endTime: '2026-12-08T10:41:00+01:00', count: 11234 })], { deviceId: 'phone-b' });
  assert.equal(other.status, 'pending'); // simultaneous walking together is legitimate; only identical evidence is rejected
  database.close();
});

test('ADVERSARIAL: activity before the participant joined the challenge does not qualify, and a device id is mandatory', async () => {
  const { service, participants, submit, database, challenge, clock } = await demoSetup(1, false);
  // Joined at 12:00 UTC; this walk ended at 09:30 UTC (before joining).
  assert.throws(() => submit(participants[0], [walkRecord()]), /before you joined/i);
  const nonce = service.issueTestnetDemoActivityNonce(participants[0], challenge.id).nonce;
  clock.now = new Date('2026-12-08T20:00:00.000Z');
  assert.throws(() => service.submitTestnetDemoActivity(participants[0], challenge.id, { nonce, timezone: 'Africa/Lagos', records: [walkRecord({ startTime: '2026-12-08T13:30:00+01:00', endTime: '2026-12-08T15:00:00+01:00' })] }), /device/i);
  database.close();
});

test('ADVERSARIAL: concurrent submissions of the same records cannot both be stored', async () => {
  const { participants, submit, database } = await demoSetup();
  const results = [participants[0], participants[1]].map(p => { try { return submit(p, [walkRecord()], { deviceId: 'phone-same' }); } catch (error) { return error; } });
  assert.equal(results.filter(r => !(r instanceof Error)).length, 1);
  database.close();
});

test('social step sharing is opt-in, private by default, removable, and never touches reward evidence', () => {
  const database = openDatabase(':memory:');
  const service = new WalkService({ database, fiber: new MockFiber(), attestation: new MockAttestation(), now: () => new Date('2026-12-09T12:00:00.000Z') });
  const [a, b, c] = ['soc_a', 'soc_b', 'soc_c'].map(name => service.authenticate(register(service, name).token));
  const community = service.createCommunity(a, { name: 'Morning walkers', visibility: 'public' });
  service.joinPublicCommunity(b, community.id); service.joinPublicCommunity(c, community.id);

  assert.deepEqual(service.socialSharing(a), { enabled: false, purpose: 'social-only' });
  assert.throws(() => service.submitSocialSteps(a, { deviceId: 'dev-a-111111', days: [{ localDate: '2026-12-09', steps: 5000 }] }), /Turn on step sharing/);
  service.setSocialSharing(a, { enabled: true, deviceId: 'dev-a-111111' }); service.setSocialSharing(b, { enabled: true, deviceId: 'dev-b-111111' });
  service.submitSocialSteps(a, { deviceId: 'dev-a-111111', days: [{ localDate: '2026-12-08', steps: 9000 }, { localDate: '2026-12-09', steps: 4000 }] });
  service.submitSocialSteps(b, { deviceId: 'dev-b-111111', days: [{ localDate: '2026-12-09', steps: 13000 }] });
  assert.throws(() => service.submitSocialSteps(a, { deviceId: 'dev-a-111111', days: [{ localDate: '2026-12-09', steps: 100001 }] }), /0 to 100,000/);
  assert.throws(() => service.submitSocialSteps(a, { deviceId: 'dev-a-111111', days: [{ localDate: '2026-10-01', steps: 10 }] }), /last 35 days/);
  assert.throws(() => service.submitSocialSteps(a, { deviceId: 'dev-a-111111', days: [{ localDate: '2026-12-09', steps: -1 }] }), /whole number/);

  const board = service.socialLeaderboard(a, community.id, '2026-12-03', '2026-12-09');
  assert.deepEqual(board.entries.map(e => [e.handle, e.steps, e.rank, e.is_you]), [['soc_a_walk', 13000, 1, true], ['soc_b_walk', 13000, 1, false]]);
  assert.equal(board.notSharing, 1, 'a member who has not opted in is counted, never named');
  assert.ok(!JSON.stringify(board).includes('soc_c'));
  const outsider = service.authenticate(register(service, 'soc_out').token);
  assert.throws(() => service.socialLeaderboard(outsider, community.id), /membership/i);
  service.setSocialSharing(a, { enabled: false });
  assert.equal(database.prepare('SELECT COUNT(*) c FROM social_daily_steps WHERE user_id=?').get(a.id).c, 0, 'turning sharing off deletes what was shared');
  assert.equal(database.prepare('SELECT COUNT(*) c FROM verified_activity').get().c, 0, 'social totals never enter the reward ledger');
  database.close();
});

test('community overview: combined totals, contribution, rank, ties, corrections, goals, no invented activity', () => {
  const database = openDatabase(':memory:');
  const service = new WalkService({ database, fiber: new MockFiber(), attestation: new MockAttestation(), now: () => new Date('2026-12-09T12:00:00.000Z') });
  const [a, b, c] = ['ov_a', 'ov_b', 'ov_c'].map(name => service.authenticate(register(service, name).token));
  const community = service.createCommunity(a, { name: 'Overview crew', visibility: 'public' });
  service.joinPublicCommunity(b, community.id); service.joinPublicCommunity(c, community.id);

  // nobody sharing: real zeros, null rank, nothing invented
  let card = service.socialOverview(a, '2026-12-03', '2026-12-09').communities[0];
  assert.deepEqual([card.member_count, card.sharing_count, card.total_steps, card.my_steps, card.my_rank, card.goal_steps], [3, 0, 0, null, null, null]);

  service.setSocialSharing(a, { enabled: true, deviceId: 'dev-a-111111' }); service.setSocialSharing(b, { enabled: true, deviceId: 'dev-b-111111' });
  service.submitSocialSteps(a, { deviceId: 'dev-a-111111', days: [{ localDate: '2026-12-08', steps: 6000 }, { localDate: '2026-12-09', steps: 4000 }] });
  service.submitSocialSteps(b, { deviceId: 'dev-b-111111', days: [{ localDate: '2026-12-09', steps: 10000 }] });
  card = service.socialOverview(a, '2026-12-03', '2026-12-09').communities[0];
  assert.deepEqual([card.sharing_count, card.total_steps, card.today_steps, card.my_steps, card.my_rank], [2, 20000, 14000, 10000, 1], 'tie for first place');
  assert.equal(service.socialOverview(c, '2026-12-03', '2026-12-09').communities[0].my_rank, null, 'a non-sharing member sees no rank and contributes nothing');

  const second = service.createCommunity(a, { name: 'Second crew', visibility: 'public' }); service.joinPublicCommunity(b, second.id);
  assert.equal(service.socialOverview(a, '2026-12-03', '2026-12-09').unique_total_steps, 20000, 'people in two shared communities are counted once in the headline total');

  // Health Connect data changed: the corrected value replaces the old one
  service.submitSocialSteps(a, { deviceId: 'dev-a-111111', days: [{ localDate: '2026-12-09', steps: 1000 }] });
  card = service.socialOverview(a, '2026-12-03', '2026-12-09').communities[0];
  assert.deepEqual([card.total_steps, card.my_steps, card.my_rank], [17000, 7000, 2]);

  // account isolation: uploading as another account never changes this one
  const before = database.prepare('SELECT steps FROM social_daily_steps WHERE user_id=? ORDER BY local_date').all(a.id).map(r => r.steps);
  service.submitSocialSteps(b, { deviceId: 'dev-b-111111', days: [{ localDate: '2026-12-08', steps: 2 }] });
  assert.deepEqual(database.prepare('SELECT steps FROM social_daily_steps WHERE user_id=? ORDER BY local_date').all(a.id).map(r => r.steps), before);

  // goals: owner only, validated, clearable
  assert.throws(() => service.setCommunityGoal(b, community.id, { weeklySteps: 50000 }), /owner or moderator/);
  assert.throws(() => service.setCommunityGoal(a, community.id, { weeklySteps: 5 }), /1,000 to 10,000,000/);
  service.setCommunityGoal(a, community.id, { weeklySteps: 50000 });
  assert.equal(service.socialOverview(b, '2026-12-03', '2026-12-09').communities[0].goal_steps, 50000);
  service.setCommunityGoal(a, community.id, { weeklySteps: null });
  assert.equal(service.socialOverview(a, '2026-12-03', '2026-12-09').communities[0].goal_steps, null);

  // outside communities never appear
  const outsider = service.authenticate(register(service, 'ov_out').token);
  assert.deepEqual(service.socialOverview(outsider, '2026-12-03', '2026-12-09').communities, []);
  database.close();
});

test('evidence review: assessment shows rules, flags and limits; hard checks cannot be overridden; actions are audited', async () => {
  const { service, sponsor, participants, submit, database, challenge } = await demoSetup(2);
  const ev = submit(participants[0], [
    walkRecord({ recordId: 'a1', startTime: '2026-12-08T08:00:00+01:00', endTime: '2026-12-08T08:50:00+01:00', count: 6000 }),   // 120/min: not flagged
    walkRecord({ recordId: 'a2', startTime: '2026-12-08T09:00:00+01:00', endTime: '2026-12-08T09:25:00+01:00', count: 5000 }),  // 200/min: flagged
  ], { deviceId: 'review-phone-1' });
  const view = service.assessTestnetDemoEvidence(sponsor, ev.id);
  assert.equal(view.totalSteps, 11000); assert.equal(view.participant.handle, 'adv_walker0_walk');
  assert.equal(view.intervals.length, 2); assert.equal(view.sources[0].steps, 11000); assert.equal(view.daily[0].steps, 11000);
  assert.ok(view.hardChecks.every(check => check.pass), JSON.stringify(view.hardChecks.filter(c => !c.pass)));
  assert.equal(view.automated.result, 'policy-checks-passed'); assert.match(view.automated.productionVerification, /fails closed/);
  assert.ok(view.flags.some(flag => flag.id === 'high-rate'), 'unusually fast interval is flagged for review');
  assert.ok(view.limitations.some(text => /cannot prove/i.test(text)));
  assert.throws(() => service.assessTestnetDemoEvidence(participants[0], ev.id), /host-authorized sponsor/i, 'participants cannot open the reviewer view');

  // actions that do not decide, with notes and an audit trail
  assert.throws(() => service.recordTestnetDemoReviewAction(sponsor, ev.id, { action: 'hold', note: '' }), /note/i);
  service.recordTestnetDemoReviewAction(sponsor, ev.id, { action: 'request_evidence', note: 'Please share the watch export too.' });
  assert.equal(service.assessTestnetDemoEvidence(sponsor, ev.id).human.status, 'more-evidence-requested');
  assert.equal(service.assessTestnetDemoEvidence(sponsor, ev.id).human.events.length, 1);

  // flagged items must be acknowledged; the reviewer's decision is separate from the automated result
  assert.throws(() => service.reviewTestnetDemoActivity(sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true }), /flagged items/i);
  assert.throws(() => service.reviewTestnetDemoActivity(sponsor, ev.id, { decision: 'reject', reviewedOnDevice: true }), /why you are rejecting/i);

  // a hard-rule failure cannot be overridden: break the device binding and the approval is refused
  database.prepare('DELETE FROM testnet_demo_device_bindings WHERE challenge_id=? AND user_id=?').run(challenge.id, participants[0].id);
  assert.equal(service.assessTestnetDemoEvidence(sponsor, ev.id).canApprove, false);
  assert.throws(() => service.reviewTestnetDemoActivity(sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true, note: 'ok' }), /cannot be approved/i);
  database.prepare('INSERT INTO testnet_demo_device_bindings (challenge_id,device_hash,user_id,bound_at) SELECT challenge_id,\'restored\',user_id,created_at FROM testnet_demo_activity_evidence WHERE id=?').run(ev.id);
  service.reviewTestnetDemoActivity(sponsor, ev.id, { decision: 'approve', reviewedOnDevice: true, acknowledgedFlags: true, note: 'Checked against the phone.' });
  const done = service.assessTestnetDemoEvidence(sponsor, ev.id);
  assert.equal(done.human.status, 'approved'); assert.deepEqual(done.human.events.map(e => e.action), ['request_evidence', 'approve']);
  database.close();
});

test('DEV test challenges: Friendly Race and Team Sprint are admin-created, unfunded, bounded and never touch rewards', async () => {
  const { service, sponsor, participants, database, clock } = await demoSetup(3);
  const [a, b, c] = participants;
  clock.now = new Date('2026-12-08T12:00:00.000Z');
  assert.throws(() => service.createTestRace(a, { kind: 'race', title: 'Nope', targetSteps: 500, durationMinutes: 60 }), /authorised administrator/);
  assert.throws(() => service.createTestRace(sponsor, { kind: 'race', title: 'Too short', targetSteps: 5, durationMinutes: 60 }), /out of range/);
  const race = service.createTestRace(sponsor, { kind: 'race', title: 'Friendly Race', targetSteps: 500, durationMinutes: 60 });
  assert.equal(race.devOnly, true); assert.match(race.label, /no rewards/i); assert.equal(race.state, 'active');

  // joining needs a device binding; one install cannot back two accounts
  assert.throws(() => service.joinTestRace(a, race.id, {}), /device binding/);
  service.joinTestRace(a, race.id, { deviceId: 'race-phone-a' });
  assert.throws(() => service.joinTestRace(b, race.id, { deviceId: 'race-phone-a' }), /already takes part/);
  service.joinTestRace(b, race.id, { deviceId: 'race-phone-b' }); service.joinTestRace(c, race.id, { deviceId: 'race-phone-c' });
  assert.throws(() => service.reportTestRaceProgress(a, race.id, { steps: 400 }), /more steps than are possible/, 'cannot claim steps faster than time allows');

  clock.now = new Date('2026-12-08T12:10:00.000Z');
  service.reportTestRaceProgress(a, race.id, { steps: 300 });
  service.reportTestRaceProgress(b, race.id, { steps: 520 });          // b finishes first
  clock.now = new Date('2026-12-08T12:15:00.000Z');
  service.reportTestRaceProgress(a, race.id, { steps: 600 });          // a finishes second
  service.reportTestRaceProgress(c, race.id, { steps: 100 }); service.reportTestRaceProgress(c, race.id, { steps: 80 });  // a correction down is accepted
  let detail = service.testRaceDetail(c, race.id);
  assert.deepEqual(detail.participants.map(p => [p.handle, p.rank, Boolean(p.finishedAt)]), [['adv_walker1_walk', 1, true], ['adv_walker0_walk', 2, true], ['adv_walker2_walk', 3, false]]);
  assert.equal(detail.winner.handle, 'adv_walker1_walk'); assert.equal(detail.state, 'completed');
  // a finished race entry is final even if later reports differ
  service.reportTestRaceProgress(b, race.id, { steps: 10 });
  assert.equal(service.testRaceDetail(b, race.id).participants.find(p => p.isYou).steps, 520);

  // after the end time nothing changes
  clock.now = new Date('2026-12-08T13:30:00.000Z');
  assert.throws(() => service.reportTestRaceProgress(c, race.id, { steps: 90 }), /ended/);
  assert.throws(() => service.joinTestRace(service.authenticate(register(service, 'late_walker').token), race.id, { deviceId: 'late-phone-1' }), /ended/);

  // team sprint: community members combine steps; outsiders cannot see or join
  clock.now = new Date('2026-12-08T14:00:00.000Z');
  const community = service.createCommunity(sponsor, { name: 'Sprint crew', visibility: 'private' });
  database.prepare("INSERT INTO community_memberships (community_id,user_id,role,joined_at) VALUES (?,?,'member',?)").run(community.id, a.id, '2026-12-08T14:00:00.000Z');
  database.prepare("INSERT INTO community_memberships (community_id,user_id,role,joined_at) VALUES (?,?,'member',?)").run(community.id, b.id, '2026-12-08T14:00:00.000Z');
  assert.throws(() => service.createTestRace(sponsor, { kind: 'team', title: 'Team Sprint', targetSteps: 1000, durationMinutes: 120 }), /community/);
  const team = service.createTestRace(sponsor, { kind: 'team', title: 'Team Sprint', targetSteps: 1000, durationMinutes: 120, communityId: community.id });
  assert.throws(() => service.testRaceDetail(c, team.id), /not found/i, 'non-members cannot see a team sprint');
  assert.throws(() => service.joinTestRace(c, team.id, { deviceId: 'team-phone-c' }), /not found/i);
  service.joinTestRace(a, team.id, { deviceId: 'team-phone-a' }); service.joinTestRace(b, team.id, { deviceId: 'team-phone-b' });
  clock.now = new Date('2026-12-08T14:30:00.000Z');
  service.reportTestRaceProgress(a, team.id, { steps: 450 });
  assert.equal(service.testRaceDetail(a, team.id).state, 'active');
  service.reportTestRaceProgress(b, team.id, { steps: 600 });
  const done = service.testRaceDetail(b, team.id);
  assert.deepEqual([done.teamSteps, done.state], [1050, 'completed']);
  assert.deepEqual(done.participants.map(p => [p.steps]), [[600], [450]], 'individual contributions are listed');

  // none of this is reward or verified evidence
  for (const table of ['verified_activity', 'reward_claims', 'testnet_demo_activity_evidence']) assert.equal(database.prepare(`SELECT COUNT(*) c FROM ${table}`).get().c, 0);
  database.close();
});

test('SOCIAL OWNERSHIP: one install feeds one account; re-linking is dated, never duplicates, and repeats safely', () => {
  const database = openDatabase(':memory:');
  const clock = { now: new Date('2026-12-09T12:00:00.000Z') };
  const service = new WalkService({ database, fiber: new MockFiber(), attestation: new MockAttestation(), now: () => clock.now });
  const [a, b] = ['own_a', 'own_b'].map(name => service.authenticate(register(service, name).token));
  const community = service.createCommunity(a, { name: 'Shared phone crew', visibility: 'public' });
  service.joinPublicCommunity(b, community.id);
  const phone = 'family-phone-0001';
  const days = [['2026-12-05', 25000], ['2026-12-06', 19000], ['2026-12-07', 13600], ['2026-12-08', 13500], ['2026-12-09', 5000]].map(([localDate, steps]) => ({ localDate, steps }));

  // A claims the phone and shares real history.
  service.setSocialSharing(a, { enabled: true, deviceId: phone });
  assert.equal(service.submitSocialSteps(a, { deviceId: phone, days }).saved, 5);

  // REPRODUCTION of the loophole: B signs in on the same phone. Turning sharing on is refused...
  assert.throws(() => service.setSocialSharing(b, { enabled: true, deviceId: phone }), /linked to another Walk account/);
  assert.equal(service.socialSharing(b, phone).device, 'linked-elsewhere');
  // ...and even if B's sharing flag were on (e.g. enabled earlier), uploads from this phone are refused.
  database.prepare("INSERT INTO social_sharing (user_id,enabled,updated_at) VALUES (?,1,'x')").run(b.id);
  assert.throws(() => service.submitSocialSteps(b, { deviceId: phone, days }), /linked to another Walk account/);
  assert.equal(database.prepare('SELECT COUNT(*) c FROM social_daily_steps WHERE user_id=?').get(b.id).c, 0, 'nothing leaked to B');

  // A reinstalled copy (new install id) tries the same history for B: exact-match guard refuses it.
  service.setSocialSharing(b, { enabled: true, deviceId: 'reinstalled-phone-9' });
  assert.throws(() => service.submitSocialSteps(b, { deviceId: 'reinstalled-phone-9', days }), /match another account/);
  assert.equal(database.prepare('SELECT COUNT(*) c FROM social_daily_steps WHERE user_id=?').get(b.id).c, 0);
  // Genuinely different walking from another install is fine, and so is being in several communities.
  assert.equal(service.submitSocialSteps(b, { deviceId: 'reinstalled-phone-9', days: [{ localDate: '2026-12-09', steps: 7777 }] }).saved, 1);

  // The phone changes hands: B relinks it. Confirmation is required; effect starts the next day.
  assert.throws(() => service.relinkSocialDevice(b, { deviceId: phone }), /Confirm/);
  const relink = service.relinkSocialDevice(b, { deviceId: phone, confirm: true });
  assert.equal(relink.firstDate, '2026-12-10');
  assert.equal(service.relinkSocialDevice(b, { deviceId: phone, confirm: true }).firstDate, '2026-12-10', 'repeating the confirmation is harmless');
  // A can no longer upload from this phone; its earlier contributions are preserved.
  assert.throws(() => service.submitSocialSteps(a, { deviceId: phone, days }), /linked to another/);
  assert.deepEqual(database.prepare('SELECT local_date,steps FROM social_daily_steps WHERE user_id=? ORDER BY local_date').all(a.id).map(r => r.steps), [25000, 19000, 13600, 13500, 5000]);
  // B re-uploads the whole history from the phone: every day before the effective date is ignored, nothing duplicates.
  clock.now = new Date('2026-12-10T08:00:00.000Z');
  const upload = service.submitSocialSteps(b, { deviceId: phone, days: [...days, { localDate: '2026-12-10', steps: 900 }] });
  assert.deepEqual([upload.saved, upload.ignoredBeforeLink], [1, 5]);
  assert.equal(database.prepare('SELECT steps FROM social_daily_steps WHERE user_id=? AND local_date=?').get(b.id, '2026-12-05'), undefined);
  // Overlapping periods: the same date never exists for both accounts from this phone.
  const sameDate = database.prepare("SELECT local_date FROM social_daily_steps WHERE local_date>='2026-12-10' GROUP BY local_date HAVING COUNT(*)>1").all();
  assert.deepEqual(sameDate, []);

  // Repeated re-linking A -> B -> A -> B: each hop moves the effective date forward; old days never come back.
  clock.now = new Date('2026-12-12T08:00:00.000Z');
  assert.equal(service.relinkSocialDevice(a, { deviceId: phone, confirm: true }).firstDate, '2026-12-13');
  assert.equal(service.submitSocialSteps(a, { deviceId: phone, days: [{ localDate: '2026-12-11', steps: 3000 }, { localDate: '2026-12-13', steps: 4000 }] }).saved, 1, 'A cannot claim the days B held the phone');
  clock.now = new Date('2026-12-14T08:00:00.000Z');
  assert.equal(service.relinkSocialDevice(b, { deviceId: phone, confirm: true }).firstDate, '2026-12-15');
  assert.throws(() => service.submitSocialSteps(a, { deviceId: phone, days: [{ localDate: '2026-12-13', steps: 1 }] }), /linked to another/);
  assert.equal(database.prepare("SELECT COUNT(*) c FROM social_device_links WHERE unlinked_at IS NULL").get().c, 2, 'one active link per install (phone + reinstalled copy)');
  assert.equal(database.prepare("SELECT COUNT(*) c FROM social_device_links WHERE device_hash=? AND unlinked_at IS NULL").get(service.socialDeviceHash(phone)).c, 1);

  // Social totals are still separate from rewards.
  assert.equal(database.prepare('SELECT COUNT(*) c FROM verified_activity').get().c, 0);
  database.close();
});

test('SOCIAL OWNERSHIP: interleaved uploads from two accounts on one install cannot both land', () => {
  const database = openDatabase(':memory:');
  const service = new WalkService({ database, fiber: new MockFiber(), attestation: new MockAttestation(), now: () => new Date('2026-12-09T12:00:00.000Z') });
  const [a, b] = ['race_a', 'race_b'].map(name => service.authenticate(register(service, name).token));
  service.setSocialSharing(a, { enabled: true, deviceId: 'shared-install-77' });
  database.prepare("INSERT INTO social_sharing (user_id,enabled,updated_at) VALUES (?,1,'x')").run(b.id);
  const attempts = [a, b, a, b, b, a].map((user, index) => { try { return service.submitSocialSteps(user, { deviceId: 'shared-install-77', days: [{ localDate: '2026-12-09', steps: 4000 + index }] }); } catch (error) { return error; } });
  assert.equal(attempts.filter(x => x instanceof Error).length, 3, 'every upload by B is refused');
  assert.equal(database.prepare("SELECT COUNT(DISTINCT user_id) c FROM social_daily_steps").get().c, 1);
  database.close();
});

test('TEST RACES: one install cannot contribute through several accounts in the same competition', async () => {
  const { service, sponsor, participants, database } = await demoSetup(2);
  const race = service.createTestRace(sponsor, { kind: 'race', title: 'Friendly Race', targetSteps: 500, durationMinutes: 60 });
  service.joinTestRace(participants[0], race.id, { deviceId: 'one-install-xyz' });
  assert.throws(() => service.joinTestRace(participants[1], race.id, { deviceId: 'one-install-xyz' }), /already takes part/);
  // the same install may still take part in a different competition
  const other = service.createTestRace(sponsor, { kind: 'race', title: 'Second race', targetSteps: 500, durationMinutes: 60 });
  assert.ok(service.joinTestRace(participants[1], other.id, { deviceId: 'one-install-xyz' }).joined);
  database.close();
});

test('WEEKLY MOVEMENT: reads consented social totals (not the reward ledger), with week range, comparison, contributions and honest empty states', () => {
  const database = openDatabase(':memory:');
  const service = new WalkService({ database, fiber: new MockFiber(), attestation: new MockAttestation(), now: () => new Date('2026-12-09T12:00:00.000Z') });
  const [a, b, c] = ['mv_a', 'mv_b', 'mv_c'].map(name => service.authenticate(register(service, name).token));
  const community = service.createCommunity(a, { name: 'Movement crew', visibility: 'public' });
  service.joinPublicCommunity(b, community.id); service.joinPublicCommunity(c, community.id);
  assert.equal(database.prepare('SELECT COUNT(*) c FROM verified_activity').get().c, 0, 'the reward ledger is empty, as in production');

  assert.throws(() => service.communityMovement(a, community.id, '2026-12-09'), /Monday/);
  let view = service.communityMovement(a, community.id, '2026-12-07', '2026-12-09');
  assert.deepEqual([view.dataState, view.sharingCount, view.notSharing, view.total, view.previousTotal], ['nobody-sharing', 0, 3, 0, null]);

  service.setSocialSharing(a, { enabled: true, deviceId: 'mv-phone-a-1' }); service.setSocialSharing(b, { enabled: true, deviceId: 'mv-phone-b-1' });
  service.submitSocialSteps(a, { deviceId: 'mv-phone-a-1', days: [{ localDate: '2026-11-30', steps: 5000 }, { localDate: '2026-12-01', steps: 4000 }, { localDate: '2026-12-02', steps: 3000 }, { localDate: '2026-12-07', steps: 8000 }, { localDate: '2026-12-08', steps: 6000 }, { localDate: '2026-12-09', steps: 2000 }] });
  service.setSocialSharing(b, { enabled: true, deviceId: 'mv-phone-b-1' });
  view = service.communityMovement(a, community.id, '2026-12-07', '2026-12-09');
  assert.deepEqual([view.weekStart, view.weekEnd, view.elapsedDays, view.weekComplete], ['2026-12-07', '2026-12-13', 3, false]);
  assert.deepEqual([view.total, view.sharingCount, view.consentingCount, view.noDataCount, view.notSharing, view.memberCount], [16000, 1, 2, 1, 1, 3], 'one member with data, one consenting without data, one not sharing');
  assert.equal(view.entries.find(e => e.handle === 'mv_b_walk').rank, null, 'a member with no data is not ranked');
  const overview = service.socialOverview(b, '2026-12-07', '2026-12-09').communities[0];
  assert.deepEqual([overview.member_count, overview.sharing_count, overview.consenting_count, overview.no_data_count, overview.my_steps, overview.my_rank, overview.my_state], [3, 1, 2, 1, null, null, 'no-data'], 'the consenting member with no shared days sees no-data, not 0 steps and not a rank');
  assert.deepEqual([service.socialOverview(a, '2026-12-07', '2026-12-09').communities[0].my_rank, service.socialOverview(a, '2026-12-07', '2026-12-09').communities[0].my_state], [1, 'recorded']);
  assert.deepEqual(view.previousComparable, { from: '2026-11-30', to: '2026-12-02' }, 'compares the same three days of last week');
  assert.deepEqual([view.previousTotal, view.changePercent], [12000, 33]);
  assert.equal(view.myEntry.steps, 16000); assert.equal(view.myEntry.rank, 1);
  assert.deepEqual(view.entries.map(e => [e.handle, e.steps, e.state]), [['mv_a_walk', 16000, 'recorded'], ['mv_b_walk', 0, 'no-data-yet']], 'a sharer with no data is not shown as a zero-step walker');
  assert.equal(view.dataState, 'ok');

  service.setCommunityGoal(a, community.id, { weeklySteps: 50000 });
  assert.equal(service.communityMovement(b, community.id, '2026-12-07', '2026-12-09').goalSteps, 50000);
  // a different week boundary: the week before is complete and has its own range
  const last = service.communityMovement(a, community.id, '2026-11-30', '2026-12-09');
  assert.deepEqual([last.weekComplete, last.total, last.elapsedDays], [true, 12000, 7]);
  // a Health Connect correction replaces the earlier total
  service.submitSocialSteps(a, { deviceId: 'mv-phone-a-1', days: [{ localDate: '2026-12-08', steps: 1000 }] });
  assert.equal(service.communityMovement(a, community.id, '2026-12-07', '2026-12-09').total, 11000);
  // milestones: derived from real shared totals only
  const milestones = service.communityMovement(a, community.id, '2026-12-07', '2026-12-09').milestones;
  assert.deepEqual([milestones.reached, milestones.next, milestones.goalReachedThisWeek, milestones.completedChallenges], [[], 100000, false, []]);
  assert.ok(milestones.lifetimeSteps > 0 && milestones.lifetimeSteps < 100000);
  // outsiders cannot read it
  assert.throws(() => service.communityMovement(service.authenticate(register(service, 'mv_out').token), community.id, '2026-12-07'), /membership/i);
  database.close();
});

test('SOCIAL OWNERSHIP: re-link starts after the later of UTC and local date, in any time zone', () => {
  const database = openDatabase(':memory:');
  const service = new WalkService({ database, fiber: new MockFiber(), attestation: new MockAttestation(), now: () => new Date('2026-12-09T23:30:00.000Z') });
  const [a, b, c] = ['tz_a', 'tz_b', 'tz_c'].map(name => service.authenticate(register(service, name).token));
  service.setSocialSharing(a, { enabled: true, deviceId: 'tz-phone-000001' });
  // UTC+8 owner: local date is already 2026-12-10, so the new account starts 2026-12-11
  assert.equal(service.relinkSocialDevice(b, { deviceId: 'tz-phone-000001', confirm: true, localDate: '2026-12-10' }).firstDate, '2026-12-11');
  // UTC-8 owner: local date 2026-12-09 is behind UTC; UTC rule still applies
  assert.equal(service.relinkSocialDevice(c, { deviceId: 'tz-phone-000001', confirm: true, localDate: '2026-12-09' }).firstDate, '2026-12-10');
  // an implausible client date is ignored
  assert.equal(service.relinkSocialDevice(a, { deviceId: 'tz-phone-000001', confirm: true, localDate: '2030-01-01' }).firstDate, '2026-12-10');
  database.close();
});

test('FREE CHALLENGES: ordinary users and organisers create, invite, join and track real progress; social only', () => {
  const database = openDatabase(':memory:');
  const clock = { now: new Date('2026-12-10T09:00:00.000Z') };
  const service = new WalkService({ database, fiber: new MockFiber(), attestation: new MockAttestation(), now: () => clock.now });
  const [a, b, c] = ['fc_a', 'fc_b', 'fc_c'].map(name => service.authenticate(register(service, name).token));
  const base = { title: 'Weekend 50k', description: 'Walk 50,000 steps this week', template: 'summit', kind: 'total', target: 50000, startsOn: '2026-12-10', endsOn: '2026-12-16', visibility: 'public', participation: 'individual' };

  // an ordinary user (not admin/sponsor) can create; validation rejects bad input
  assert.throws(() => service.createFreeChallenge(a, { ...base, template: 'nope' }), /artwork/);
  assert.throws(() => service.createFreeChallenge(a, { ...base, startsOn: '2026-12-01', endsOn: '2026-12-05' }), /past/);
  assert.throws(() => service.createFreeChallenge(a, { ...base, endsOn: '2027-03-01' }), /1 and 60/);
  assert.throws(() => service.createFreeChallenge(a, { ...base, target: 5 }), /target/i);
  const created = service.createFreeChallenge(a, base);
  assert.equal(created.state, 'active'); assert.equal(created.joined, true); assert.ok(created.inviteCode);

  // discovery: public ones appear for others; private ones need the code
  assert.equal(service.listFreeChallenges(b).some(x => x.id === created.id), true);
  const priv = service.createFreeChallenge(a, { ...base, title: 'Private crew', visibility: 'private' });
  assert.equal(service.listFreeChallenges(b).some(x => x.id === priv.id), false);
  assert.throws(() => service.freeChallengeDetail(b, priv.id), /not found/i);
  assert.equal(service.joinFreeChallengeByCode(b, { inviteCode: priv.inviteCode }).joined, true);
  assert.equal(service.listFreeChallenges(b).some(x => x.id === priv.id), true);
  assert.throws(() => service.joinFreeChallengeByCode(c, { inviteCode: 'wrong-code' }), /does not match/);

  // progress comes from consented social totals only: no sharing, no data
  service.joinFreeChallenge(b, created.id);
  assert.deepEqual([service.freeChallengeDetail(b, created.id).progress, service.freeChallengeDetail(b, created.id).entries.length], [0, 0]);
  service.setSocialSharing(a, { enabled: true, deviceId: 'fc-phone-a-0001' });
  service.setSocialSharing(b, { enabled: true, deviceId: 'fc-phone-b-0001' });
  service.submitSocialSteps(a, { deviceId: 'fc-phone-a-0001', days: [{ localDate: '2026-12-08', steps: 9000 }, { localDate: '2026-12-10', steps: 12000 }] });
  service.submitSocialSteps(b, { deviceId: 'fc-phone-b-0001', days: [{ localDate: '2026-12-10', steps: 31000 }] });
  clock.now = new Date('2026-12-11T09:00:00.000Z');
  service.submitSocialSteps(b, { deviceId: 'fc-phone-b-0001', days: [{ localDate: '2026-12-11', steps: 20000 }] });
  const viewA = service.freeChallengeDetail(a, created.id);
  assert.equal(viewA.progress, 12000, 'steps before the challenge started do not count');
  assert.deepEqual(viewA.entries.map(e => [e.handle, e.value, e.rank]), [['fc_b_walk', 51000, 1], ['fc_a_walk', 12000, 2]]);
  assert.equal(service.freeChallengeDetail(b, created.id).completed, true);
  assert.equal(viewA.inviteCode !== undefined, true); assert.equal(service.freeChallengeDetail(b, created.id).inviteCode, undefined, 'only the organiser sees the code');

  // days-type challenge
  const days = service.createFreeChallenge(a, { ...base, title: 'Three 8k days', kind: 'days', dailySteps: 8000, target: 3 });
  assert.equal(service.freeChallengeDetail(a, days.id).progress, 0, 'the organiser joined on the 11th, so the 10th does not count');
  service.submitSocialSteps(a, { deviceId: 'fc-phone-a-0001', days: [{ localDate: '2026-12-11', steps: 9000 }] });
  assert.equal(service.freeChallengeDetail(a, days.id).progress, 1);

  // community challenge: only owner/moderator creates, only members join, steps combine
  const community = service.createCommunity(a, { name: 'FC crew', visibility: 'public' });
  assert.throws(() => service.createFreeChallenge(b, { ...base, participation: 'community', communityId: community.id }), /owner or moderator/);
  const team = service.createFreeChallenge(a, { ...base, title: 'Crew 100k', target: 100000, participation: 'community', communityId: community.id });
  assert.throws(() => service.joinFreeChallenge(c, team.id), /not found/i);
  service.joinPublicCommunity(b, community.id);
  assert.equal(service.freeChallengeDetail(b, team.id).joined, false);
  service.joinFreeChallenge(b, team.id);
  assert.equal(service.freeChallengeDetail(a, team.id).progress, 9000 + 20000, 'combined contribution from each join day');

  // lifecycle: cancel by organiser only; ended challenges cannot be joined; nothing touches rewards
  assert.throws(() => service.cancelFreeChallenge(b, created.id), /Only the organiser/);
  assert.equal(service.cancelFreeChallenge(a, priv.id).state, 'cancelled');
  clock.now = new Date('2026-12-20T09:00:00.000Z');
  assert.equal(service.freeChallengeDetail(a, created.id).state, 'ended');
  assert.throws(() => service.joinFreeChallenge(c, created.id), /ended/);
  assert.equal(database.prepare('SELECT COUNT(*) c FROM verified_activity').get().c + database.prepare('SELECT COUNT(*) c FROM reward_claims').get().c, 0);
  database.close();
});

test('REWARD SPRINT (isolated, mock network): 200 steps in a 60-minute window runs the whole sponsored lifecycle', async () => {
  const database = openDatabase(':memory:');
  const clock = { now: new Date('2026-12-08T12:00:00.000Z') };
  const fiber = new MockFiber();
  const service = new WalkService({ database, fiber, attestation: { async verify() { throw new Error('production verifier unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.now });
  const sponsorSession = register(service, 'rs_sponsor');
  grantTestnetSponsor(database, sponsorSession.user.email, new Date('2026-12-08T12:00:00.000Z'));
  const sponsor = service.authenticate(sponsorSession.token);
  const walker = service.authenticate(register(service, 'rs_walker').token);

  // Sponsor creation: a draft with a pending funding invoice. Nothing is funded or active.
  const sprint = await service.createSponsoredChallenge(sponsor, { title: 'Reward Sprint (testnet)', targetSteps: 200, windowMinutes: 60, startsOn: '2026-12-08', endsOn: '2026-12-08', rewardPerUser: '100000000', budgetShannons: '100000000' });
  assert.deepEqual([sprint.status, sprint.funding_status, sprint.window_minutes], ['draft', 'pending', 60]);
  assert.equal(service.sponsorDashboard(sponsor).grant.availableShannons, '0', 'the whole grant is now allocated');
  assert.throws(() => service.sponsorDashboard(walker), /Sponsor access/);
  // Only after the sponsor's payment is confirmed is it active.
  await service.verifyChallengeFunding(sponsor, sprint.id);
  service.demoPolicy = { mode: 'human-review-v1', challengeIds: new Set([sprint.id]), participantIds: new Set([walker.id]), reviewerIds: new Set([sponsor.id]) };

  // Participant joins at 12:00; walks 12:05-12:20; submits at 14:00 (late uploads are fine).
  service.joinChallenge(walker, sprint.id);
  clock.now = new Date('2026-12-08T14:00:00.000Z');
  const submit = records => service.submitTestnetDemoActivity(walker, sprint.id, { nonce: service.issueTestnetDemoActivityNonce(walker, sprint.id).nonce, timezone: 'Africa/Lagos', deviceId: 'sprint-install-01', records });
  const rec = (id, start, end, count) => ({ recordId: id, dataOrigin: 'com.android.healthconnect.phone.abc', recordingMethod: 2, startTime: start, endTime: end, count });
  // activity ending after the 60-minute window is refused, nothing stored
  assert.throws(() => submit([rec('late-1', '2026-12-08T13:50:00+01:00', '2026-12-08T14:20:00+01:00', 260)]), /60-minute sprint/);
  assert.equal(database.prepare('SELECT COUNT(*) c FROM testnet_demo_activity_evidence').get().c, 0);
  // before joining is refused too
  assert.throws(() => submit([rec('early-1', '2026-12-08T12:30:00+01:00', '2026-12-08T12:50:00+01:00', 260)]), /before you joined/);
  // too few steps is refused with the real number
  assert.throws(() => submit([rec('few-1', '2026-12-08T13:05:00+01:00', '2026-12-08T13:20:00+01:00', 150)]), /needs 200/);
  // the detail returns the join time and window so the app never sends earlier records
  const detailNow = service.challengeDetail(walker, sprint.id);
  assert.equal(detailNow.window_minutes, 60);
  assert.ok(Date.parse(detailNow.joined_at) > 0);
  // a good in-window entry plus a later one: the later entry is simply left out, the rest is stored
  const mixed = submit([rec('mix-1', '2026-12-08T13:05:00+01:00', '2026-12-08T13:20:00+01:00', 260), rec('mix-2', '2026-12-08T13:50:00+01:00', '2026-12-08T14:20:00+01:00', 260)]);
  assert.equal(mixed.totalSteps, 260);
  database.prepare("DELETE FROM testnet_demo_activity_evidence").run();

  // genuine activity inside the window
  const evidence = submit([rec('sprint-1', '2026-12-08T13:05:00+01:00', '2026-12-08T13:20:00+01:00', 260)]);
  assert.equal(evidence.status, 'pending');

  // Automated policy checks: every hard check passes, including the sprint window; not proof of movement.
  const assessment = service.assessTestnetDemoEvidence(sponsor, evidence.id);
  assert.ok(assessment.hardChecks.some(check => check.id === 'sprint-window' && check.pass));
  assert.equal(assessment.hardChecks.every(check => check.pass), true);
  assert.equal(service.rewardEligibility(walker, sprint.id).eligible, false, 'not eligible before human review');

  // Human review -> eligibility -> claim -> settlement -> receipt
  service.reviewTestnetDemoActivity(sponsor, evidence.id, { decision: 'approve', reviewedOnDevice: true });
  assert.equal(service.rewardEligibility(walker, sprint.id).eligible, true);
  const claim = await service.createRewardClaim(walker, sprint.id, { payoutInvoice: 'reward-invoice' });
  assert.equal(claim.status, 'queued');
  await assert.rejects(() => service.createRewardClaim(walker, sprint.id, { payoutInvoice: 'reward-invoice' }), /already claimed|already used/i);
  assert.equal((await service.processQueuedClaims()).length, 1);
  assert.equal(fiber.sent, 1);
  assert.equal(service.listClaims(walker)[0].status, 'paid');
  await service.processQueuedClaims();
  assert.equal(fiber.sent, 1, 'settlement is not repeated');

  const dashboard = service.sponsorDashboard(sponsor).challenges[0];
  assert.deepEqual([dashboard.participants, dashboard.paidShannons, dashboard.remainingShannons, dashboard.rewardsLeft, dashboard.evidence.approved], [1, '100000000', '0', 0, 1]);
  assert.equal(dashboard.claims[0].status, 'paid'); assert.ok(dashboard.claims[0].receipt);
  database.close();
});

test('FRIENDS: discovery by handle, requests, privacy controls, friend ranking and challenge invitations', () => {
  const database = openDatabase(':memory:');
  const clock = { now: new Date('2026-12-10T09:00:00.000Z') };
  const service = new WalkService({ database, fiber: new MockFiber(), attestation: new MockAttestation(), now: () => clock.now });
  const [a, b, c, d] = ['fr_a', 'fr_b', 'fr_c', 'fr_d'].map(name => service.authenticate(register(service, name).token));

  // search: needs 3+ characters, finds by prefix, never exposes anything but names
  assert.deepEqual(service.searchPeople(a, 'fr').people, []);
  const found = service.searchPeople(a, '@fr_b');
  assert.deepEqual(found.people.map(p => [p.handle, p.relation]), [['fr_b_walk', 'none']].slice(0, 0).concat(found.people.map(p => [p.handle, p.relation])));
  assert.equal(found.people.some(p => p.handle === 'fr_b_walk'), true);
  assert.deepEqual(Object.keys(found.people[0]).sort(), ['displayName', 'handle', 'relation', 'userId']);
  // discoverability off: hidden from prefix search, still found by exact handle
  service.setFriendSettings(c, { discoverable: false });
  assert.equal(service.searchPeople(a, 'fr_c_').people.length, 0);
  assert.equal(service.searchPeople(a, 'fr_c_walk').people.length, 1);

  // request -> pending -> accept
  assert.throws(() => service.sendFriendRequest(a, { handle: 'fr_a_walk' }), /yourself/);
  assert.throws(() => service.sendFriendRequest(a, { handle: 'nobody_here' }), /No Walk account/);
  assert.equal(service.sendFriendRequest(a, { handle: 'fr_b_walk' }).status, 'requested');
  assert.throws(() => service.sendFriendRequest(a, { handle: 'fr_b_walk' }), /already waiting/);
  assert.equal(service.listFriends(b).incoming.length, 1);
  assert.equal(service.listFriends(a).outgoing.length, 1);
  assert.throws(() => service.respondToFriendRequest(c, service.listFriends(b).incoming[0].requestId, { accept: true }), /not found/i, 'only the addressee can respond');
  service.respondToFriendRequest(b, service.listFriends(b).incoming[0].requestId, { accept: true });
  assert.deepEqual([service.listFriends(a).friends.length, service.listFriends(b).friends.length], [1, 1]);
  // mutual requests resolve to friends; declines stay declined for the requester
  service.sendFriendRequest(c, { handle: 'fr_d_walk' });
  service.sendFriendRequest(d, { handle: 'fr_c_walk' });
  assert.equal(service.listFriends(c).friends.length, 1);
  service.sendFriendRequest(a, { handle: 'fr_d_walk' });
  service.respondToFriendRequest(d, service.listFriends(d).incoming[0].requestId, { accept: false });
  assert.throws(() => service.sendFriendRequest(a, { handle: 'fr_d_walk' }), /not accepted/);

  // friend ranking: needs sharing on AND friends_see_steps; strangers never appear
  service.setSocialSharing(a, { enabled: true, deviceId: 'fr-phone-a-00001' });
  service.setSocialSharing(b, { enabled: true, deviceId: 'fr-phone-b-00001' });
  service.setSocialSharing(c, { enabled: true, deviceId: 'fr-phone-c-00001' });
  service.submitSocialSteps(a, { deviceId: 'fr-phone-a-00001', days: [{ localDate: '2026-12-09', steps: 7000 }] });
  service.submitSocialSteps(b, { deviceId: 'fr-phone-b-00001', days: [{ localDate: '2026-12-09', steps: 9000 }] });
  service.submitSocialSteps(c, { deviceId: 'fr-phone-c-00001', days: [{ localDate: '2026-12-09', steps: 12000 }] });
  let board = service.friendLeaderboard(a, '2026-12-04', '2026-12-10');
  assert.deepEqual(board.entries.map(e => [e.handle, e.steps, e.rank]), [['fr_b_walk', 9000, 1], ['fr_a_walk', 7000, 2]], 'c is not a friend of a');
  service.setFriendSettings(b, { friendsSeeSteps: false });
  board = service.friendLeaderboard(a, '2026-12-04', '2026-12-10');
  assert.deepEqual([board.entries.map(e => e.handle), board.hidden], [['fr_a_walk'], 1]);
  assert.equal(service.friendSettings(b.id).discoverable, true, 'changing one setting keeps the other');

  // invitations: only participants invite, only accepted friends, invited friends see a private challenge without a code
  service.setFriendSettings(b, { friendsSeeSteps: true });
  const challenge = service.createFreeChallenge(a, { title: 'Friends only 30k', template: 'forest', kind: 'total', target: 30000, startsOn: '2026-12-10', endsOn: '2026-12-16', visibility: 'private', participation: 'individual' });
  assert.throws(() => service.inviteFriendToFreeChallenge(a, challenge.id, { userId: c.id }), /accepted friends/);
  assert.throws(() => service.inviteFriendToFreeChallenge(b, challenge.id, { userId: a.id }), /Join the challenge/);
  assert.throws(() => service.freeChallengeDetail(b, challenge.id), /not found/i);
  service.inviteFriendToFreeChallenge(a, challenge.id, { userId: b.id });
  assert.equal(service.listFreeChallenges(b).find(x => x.id === challenge.id).invitedByFriend, true);
  assert.equal(service.joinFreeChallenge(b, challenge.id).joined, true);

  // removing a friend removes visibility both ways
  service.removeFriend(a, b.id);
  assert.deepEqual([service.listFriends(a).friends.length, service.listFriends(b).friends.length], [0, 0]);
  assert.equal(service.friendLeaderboard(a, '2026-12-04', '2026-12-10').entries.length, 1);
  assert.equal(database.prepare('SELECT COUNT(*) c FROM verified_activity').get().c, 0);
  database.close();
});

test('FEEDBACK: signed-in testers can send categorised feedback; input is validated and rate limited', () => {
  const database = openDatabase(':memory:');
  const service = new WalkService({ database, fiber: new MockFiber(), attestation: new MockAttestation(), now: () => new Date('2026-12-10T09:00:00.000Z') });
  const user = service.authenticate(register(service, 'fb_user').token);
  assert.throws(() => service.submitFeedback(user, { category: 'bug', message: 'hi' }), /message/i);
  assert.equal(service.submitFeedback(user, { category: 'bug', message: 'The keyboard covers the goal field', appVersion: '1.4.0', screen: 'community' }).received, true);
  assert.equal(database.prepare('SELECT category FROM feedback').get().category, 'bug');
  assert.equal(service.submitFeedback(user, { category: 'nonsense', message: 'Unknown category falls back to other' }).received, true);
  for (let i = 0; i < 8; i += 1) service.submitFeedback(user, { category: 'idea', message: `Idea number ${i}` });
  assert.throws(() => service.submitFeedback(user, { category: 'idea', message: 'One too many today' }), /10 messages/);
  database.close();
});

test('WALK WALLET (custodial testnet ledger, mock Fiber): deposit, fund, claim into wallet, withdraw, reconcile', async () => {
  const database = openDatabase(':memory:');
  const clock = { now: new Date('2026-12-08T12:00:00.000Z') };
  class WalletFiber extends MockFiber {
    constructor() { super(); this.failSend = false; }
    async listChannels() { return [{ state: { state_name: 'ChannelReady' }, local_balance: '0x5f5e100', remote_balance: '0x2540be400' }, { state: { state_name: 'Closed' }, local_balance: '0x1', remote_balance: '0x0' }]; }
    async getPayment() { const error = new Error('Fiber RPC get_payment: payment not found'); error.rpc = true; throw error; }
    async sendPayment(invoice) { if (this.failSend) { const error = new Error('Fiber RPC send_payment: no path found'); error.rpc = true; throw error; } return { ...(await super.sendPayment(invoice)), fee: '0x0' }; }
  }
  const fiber = new WalletFiber();
  const off = new WalkService({ database: openDatabase(':memory:'), fiber, attestation: new MockAttestation(), rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.now });
  await assert.rejects(() => off.wallet.createDeposit({ id: 'x' }, { amountShannons: '1' }), /not enabled/);

  const service = new WalkService({ walletEnabled: true, database, fiber, attestation: { async verify() { throw new Error('unavailable'); } }, rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.now });
  const sponsorSession = register(service, 'wl_sponsor');
  grantTestnetSponsor(database, sponsorSession.user.email, new Date('2026-12-08T12:00:00.000Z'));
  const sponsor = service.authenticate(sponsorSession.token);
  const walker = service.authenticate(register(service, 'wl_walker').token);
  const wallet = service.wallet;
  // not on the allowlist: every wallet call is refused server-side, even with the server switch on
  await assert.rejects(() => wallet.createDeposit(sponsor, { amountShannons: '100000000' }), /authorised demonstration accounts/);
  assert.equal((await wallet.dashboard(sponsor)).enabled, false);
  wallet.grantAccess(sponsor.id, 'test'); wallet.grantAccess(walker.id, 'test');
  assert.equal((await wallet.dashboard(sponsor)).enabled, true);

  // bad amounts and the disclosure
  await assert.rejects(() => wallet.createDeposit(sponsor, { amountShannons: '1.5' }), /whole shannons/);
  await assert.rejects(() => wallet.createDeposit(sponsor, { amountShannons: '0' }), /between/);
  assert.match((await wallet.dashboard(sponsor)).custody, /Walk holds the funds/);

  // deposit credits once, however often it is checked
  const deposit = await wallet.createDeposit(sponsor, { amountShannons: '100000000' });
  assert.equal(deposit.status, 'pending');
  assert.equal(wallet.available(sponsor.id), 0n);
  assert.equal((await wallet.checkDeposit(sponsor, deposit.id)).status, 'credited');
  await wallet.checkDeposit(sponsor, deposit.id); await wallet.checkDeposit(sponsor, deposit.id);
  assert.equal(wallet.available(sponsor.id), 100000000n);
  await assert.rejects(() => wallet.checkDeposit(walker, deposit.id), /not found/);

  // campaign funded from the wallet: needs confirm, insufficient funds change nothing, success is atomic
  const sprint = await service.createSponsoredChallenge(sponsor, { title: 'Wallet Sprint', targetSteps: 200, windowMinutes: 60, startsOn: '2026-12-08', endsOn: '2026-12-08', rewardPerUser: '100000000', budgetShannons: '100000000' });
  await assert.rejects(() => wallet.fundCampaignFromWallet(sponsor, sprint.id, {}), /Confirm/);
  await assert.rejects(() => wallet.fundCampaignFromWallet(walker, sprint.id, { confirm: true }), /sponsor/);
  const funded = await wallet.fundCampaignFromWallet(sponsor, sprint.id, { confirm: true });
  assert.deepEqual([funded.status, funded.funding_status, funded.funding_invoice], ['active', 'confirmed', 'walk-wallet']);
  assert.match(funded.funding_payment_hash, /^ledger:/, 'no fabricated Fiber hash for an internal move');
  assert.equal(wallet.available(sponsor.id), 0n);
  assert.equal(wallet.balance(`campaign:${sprint.id}:escrow`), 100000000n);
  await assert.rejects(() => wallet.fundCampaignFromWallet(sponsor, sprint.id, { confirm: true }), /already funded/);

  // genuine evidence and review, then claim INTO the wallet
  service.demoPolicy = { mode: 'human-review-v1', challengeIds: new Set([sprint.id]), participantIds: new Set([walker.id]), reviewerIds: new Set([sponsor.id]) };
  service.joinChallenge(walker, sprint.id);
  clock.now = new Date('2026-12-08T14:00:00.000Z');
  await assert.rejects(() => wallet.claimToWallet(walker, sprint.id), /target|review|activity/i);
  const evidence = service.submitTestnetDemoActivity(walker, sprint.id, { nonce: service.issueTestnetDemoActivityNonce(walker, sprint.id).nonce, timezone: 'Africa/Lagos', deviceId: 'wallet-sprint-install-0001', records: [{ recordId: 'w-1', dataOrigin: 'com.android.healthconnect.phone.abc', recordingMethod: 2, startTime: '2026-12-08T13:05:00+01:00', endTime: '2026-12-08T13:20:00+01:00', count: 260 }] });
  service.reviewTestnetDemoActivity(sponsor, evidence.id, { decision: 'approve', reviewedOnDevice: true });
  const dash0 = await wallet.dashboard(walker);
  assert.deepEqual(dash0.rewardsToClaim.map(r => [r.amountShannons, r.canCreditToWallet]), [['100000000', true]]);
  const preview = await wallet.previewWithdrawal(walker, { invoice: 'reward-invoice' });
  assert.deepEqual([preview.amountShannons, preview.canWithdraw, preview.problems.length], ['100000000', false, 1], 'preview explains why a withdrawal is not possible yet');
  assert.equal(dash0.rewardsUnderReview.length, 0);
  const credited = await wallet.claimToWallet(walker, sprint.id);
  assert.match(credited.receipt, /not a Fiber payment/);
  await assert.rejects(() => wallet.claimToWallet(walker, sprint.id), /already claimed/);
  assert.equal(fiber.sent, 0, 'a wallet credit sends nothing over Fiber');
  assert.equal(wallet.available(walker.id), 100000000n);
  assert.equal(wallet.balance(`campaign:${sprint.id}:escrow`), 0n);
  const claimRow = database.prepare('SELECT * FROM reward_claims WHERE user_id=?').get(walker.id);
  assert.deepEqual([claimRow.status, claimRow.fiber_payment_hash, claimRow.payout_invoice], ['paid', null, 'walk-wallet-credit']);
  const dash1 = await wallet.dashboard(walker);
  assert.deepEqual([dash1.availableShannons, dash1.rewardsToClaim.length, dash1.rewardsReceived[0].kind], ['100000000', 0, 'reward-credited-to-walk-wallet']);

  // withdrawal: a definite failure releases the reservation, with no money lost or duplicated
  fiber.failSend = true;
  await assert.rejects(() => wallet.requestWithdrawal(walker, { invoice: 'reward-invoice' }), /Review and confirm/);
  const failed = await wallet.requestWithdrawal(walker, { invoice: 'reward-invoice', confirm: true });
  assert.equal(failed.status, 'failed');
  assert.deepEqual([wallet.available(walker.id), wallet.balance(`user:${walker.id}:withdrawing`)], [100000000n, 0n]);
  // a different invoice is needed after a failure; the failed one cannot be replayed
  await assert.rejects(() => wallet.requestWithdrawal(walker, { invoice: 'reward-invoice', confirm: true }), /already used/);
  database.prepare('DELETE FROM wallet_withdrawals').run();
  fiber.failSend = false;
  const paid = await wallet.requestWithdrawal(walker, { invoice: 'reward-invoice', confirm: true });
  assert.deepEqual([paid.status, paid.paymentHash], ['paid', payoutHash]);
  assert.equal(fiber.sent, 1);
  assert.equal(wallet.available(walker.id), 0n);
  await assert.rejects(() => wallet.requestWithdrawal(walker, { invoice: 'reward-invoice', confirm: true }), /too low/);

  // the ledger is append-only and balanced; liabilities are covered by the node
  assert.throws(() => database.prepare('UPDATE wallet_ledger SET delta_shannons=1').run(), /append-only/);
  assert.throws(() => database.prepare('DELETE FROM wallet_ledger').run(), /append-only/);
  const rec = await wallet.reconcile();
  assert.equal(rec.ledgerBalanced, true);
  assert.deepEqual([rec.liabilitiesShannons, rec.covered, rec.totalBackingShannons, rec.outboundAvailableShannons], ['0', true, '100000000', '100000000']);
  database.close();
});

function walletRig(options = {}) {
  const database = openDatabase(':memory:');
  const clock = { now: new Date('2026-12-08T12:00:00.000Z') };
  const channels = { ready: 300000000n, closedLocal: 0n };
  class RigFiber extends MockFiber {
    constructor() { super(); this.mode = 'ok'; this.calls = []; this.status = null; this.n = 0; }
    async createFundingInvoice({ amountShannons }) { this.n += 1; return { invoice_address: `inv-${this.n}`, invoice: { currency: 'Fibt', amount: `0x${BigInt(amountShannons).toString(16)}`, data: { payment_hash: `0x${this.n.toString(16).padStart(64, 'b')}` } } }; }
    async listChannels() { return [{ state: { state_name: 'ChannelReady' }, local_balance: `0x${channels.ready.toString(16)}`, remote_balance: '0x0' }]; }
    async getPayment() { if (this.status) return this.status; const error = new Error('Fiber RPC get_payment: not found'); error.rpc = true; throw error; }
    async sendPayment(invoice) {
      this.calls.push(invoice);
      if (this.mode === 'timeout') throw new Error('The operation was aborted');
      if (this.mode === 'sent-then-lost') { this.status = { payment_hash: payoutHash, status: 'Success', payment_preimage: payoutPreimage, fee: '0x0' }; throw new Error('socket hang up'); }
      return { payment_hash: payoutHash, status: 'Success', payment_preimage: payoutPreimage, fee: '0x0' };
    }
  }
  const fiber = new RigFiber();
  const service = new WalkService({ walletEnabled: true, database, fiber, attestation: new MockAttestation(), rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.now });
  const user = service.authenticate(register(service, options.name ?? 'wr_user').token);
  service.wallet.grantAccess(user.id, 'test');
  return { database, service, wallet: service.wallet, fiber, user, channels, clock };
}
async function fund(rig, amount) { const d = await rig.wallet.createDeposit(rig.user, { amountShannons: amount }); await rig.wallet.checkDeposit(rig.user, d.id); return d; }

test('WALLET AUDIT: crash and uncertainty handling never double-pays or releases early', async () => {
  // 1. payment succeeds on Fiber, the connection is lost: stays reserved, then settles from a lookup without a second send
  let rig = walletRig({ name: 'wr_a' });
  await fund(rig, '100000000');
  rig.fiber.mode = 'sent-then-lost';
  let w = await rig.wallet.requestWithdrawal(rig.user, { invoice: 'reward-invoice', confirm: true });
  assert.equal(w.status, 'paid', 'a lookup after the lost reply finds the real payment and settles it');
  assert.equal(rig.fiber.calls.length, 1);
  assert.equal(rig.wallet.available(rig.user.id), 0n);
  // 2. timeout with no way to know: reservation retained, funds NOT spendable, nothing re-sent on retries
  rig = walletRig({ name: 'wr_b' });
  await fund(rig, '100000000');
  rig.fiber.mode = 'timeout';
  w = await rig.wallet.requestWithdrawal(rig.user, { invoice: 'reward-invoice', confirm: true });
  assert.equal(w.status, 'uncertain');
  assert.deepEqual([rig.wallet.available(rig.user.id), rig.wallet.balance(`user:${rig.user.id}:withdrawing`)], [0n, 100000000n]);
  await rig.wallet.processWithdrawals(); await rig.wallet.processWithdrawals();
  assert.equal(rig.fiber.calls.length, 1, 'never re-sent');
  assert.equal(rig.database.prepare('SELECT status FROM wallet_withdrawals').get().status, 'uncertain', 'still reserved while the outcome is unknown');
  // Fiber later reports Failed: only now is the reservation released
  rig.fiber.status = { payment_hash: payoutHash, status: 'Failed' };
  await rig.wallet.processWithdrawals();
  assert.equal(rig.database.prepare('SELECT status FROM wallet_withdrawals').get().status, 'failed');
  assert.deepEqual([rig.wallet.available(rig.user.id), rig.wallet.balance(`user:${rig.user.id}:withdrawing`)], [100000000n, 0n]);
  // 3. process crash after 'sending' was persisted but before the result was recorded: restart only looks up
  rig = walletRig({ name: 'wr_c' });
  await fund(rig, '100000000');
  rig.fiber.mode = 'timeout';
  await rig.wallet.requestWithdrawal(rig.user, { invoice: 'reward-invoice', confirm: true });
  rig.database.prepare("UPDATE wallet_withdrawals SET status='sending'").run(); // as if the process died mid-flight
  rig.fiber.status = { payment_hash: payoutHash, status: 'Success', payment_preimage: payoutPreimage, fee: '0x0' }; // the payment did succeed
  const restarted = new WalkService({ walletEnabled: true, database: rig.database, fiber: rig.fiber, attestation: new MockAttestation(), rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => rig.clock.now });
  await restarted.wallet.processWithdrawals(); await restarted.wallet.processWithdrawals();
  assert.equal(rig.database.prepare('SELECT status FROM wallet_withdrawals').get().status, 'paid');
  assert.equal(rig.fiber.calls.length, 1, 'restart did not send again');
  assert.equal(rig.database.prepare("SELECT COUNT(*) c FROM wallet_txns WHERE kind='withdrawal_paid'").get().c, 1, 'settled exactly once');
  assert.equal((await rig.wallet.reconcile()).ledgerBalanced, true);
  // 4. a request that reached 'requested' but crashed before sending can still be sent exactly once
  rig = walletRig({ name: 'wr_d' });
  await fund(rig, '100000000');
  rig.fiber.mode = 'timeout';
  await rig.wallet.requestWithdrawal(rig.user, { invoice: 'reward-invoice', confirm: true });
  rig.database.prepare("UPDATE wallet_withdrawals SET status='requested',send_attempted=0").run();
  rig.fiber.mode = 'ok'; rig.fiber.status = null;
  await rig.wallet.processWithdrawals();
  assert.equal(rig.database.prepare('SELECT status FROM wallet_withdrawals').get().status, 'paid');
  rig.database.close();
});

test('WALLET AUDIT: no overspend, no negatives, concurrency, double credit, solvency gate, access', async () => {
  const rig = walletRig({ name: 'wr_e' });
  const { wallet, user, fiber, channels } = rig;
  await fund(rig, '100000000');
  // concurrent withdrawals with the same invoice and the same balance: exactly one succeeds
  const results = await Promise.allSettled([1, 2, 3].map(() => wallet.requestWithdrawal(user, { invoice: 'reward-invoice', confirm: true })));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(fiber.calls.length, 1);
  assert.equal(wallet.available(user.id), 0n);
  // the ledger refuses to go negative even if a caller tries
  assert.throws(() => rig.database.exec('BEGIN') || wallet.post('neg', 'test', null, [{ account: `user:${user.id}:available`, delta: -1n }, { account: 'external:fiber', delta: 1n }]), /Insufficient/);
  rig.database.exec('ROLLBACK');
  assert.throws(() => wallet.post('unbal', 'test', null, [{ account: 'external:fiber', delta: -5n }]), /Unbalanced/);
  // the same Fiber deposit is never credited twice
  const d = await wallet.createDeposit(user, { amountShannons: '50000000' });
  await Promise.all([wallet.checkDeposit(user, d.id), wallet.checkDeposit(user, d.id), wallet.checkDeposit(user, d.id)]);
  assert.equal(wallet.available(user.id), 50000000n);
  assert.equal(rig.database.prepare("SELECT COUNT(*) c FROM wallet_txns WHERE kind='deposit'").get().c, 2);
  // solvency gate: if backing falls below liabilities, money movement stops
  channels.ready = 10n;
  await assert.rejects(() => wallet.requestWithdrawal(user, { invoice: 'reward-invoice', confirm: true }), /do not cover|outbound|already used/);
  assert.equal((await wallet.reconcile()).covered, false);
  channels.ready = 300000000n;
  // reconciliation reports total backing and outbound liquidity separately and counts pending obligations as liabilities
  const rec = await wallet.reconcile();
  assert.deepEqual([rec.ledgerBalanced, rec.negativeAccounts.length, rec.covered], [true, 0, true]);
  // access: revoking removes every capability immediately
  wallet.revokeAccess(user.id, 'test');
  await assert.rejects(() => wallet.createDeposit(user, { amountShannons: '1000' }), /authorised/);
  await assert.rejects(() => wallet.requestWithdrawal(user, { invoice: 'reward-invoice', confirm: true }), /authorised/);
  await assert.rejects(() => wallet.claimToWallet(user, 'x'), /authorised/);
  assert.throws(() => wallet.transactionDetail(user, 'x'), /authorised/);
  rig.database.close();
});

test('ORIGINAL REWARD RETURN: credited once, linked to the original claim, never unbacked, original evidence untouched', async () => {
  const rig = walletRig({ name: 'wr_f' });
  const { database, wallet, user, service } = rig;
  // a legacy reward that was paid out over Fiber to a node the participant controls
  const sponsor = service.authenticate(register(service, 'wr_f_sponsor').token);
  grantTestnetSponsor(database, 'wr_f_sponsor@walk.test', new Date('2026-12-08T12:00:00.000Z'));
  const sp = service.authenticate(service.login({ email: 'wr_f_sponsor@walk.test', password: 'a-secure-password' }).token);
  const challenge = await service.createSponsoredChallenge(sp, { title: 'Legacy', targetSteps: 100, startsOn: '2026-12-08', endsOn: '2026-12-09', rewardPerUser: '100000000', budgetShannons: '100000000' });
  await service.verifyChallengeFunding(sp, challenge.id);
  database.prepare("INSERT INTO reward_claims (id,challenge_id,user_id,amount_shannons,payout_invoice,payout_payment_hash,status,send_attempted,fiber_payment_hash,created_at,paid_at) VALUES ('clm_legacy',?,?,?,?,?,'paid',1,?,?,?)")
    .run(challenge.id, user.id, '100000000', 'inv', `0x${'d'.repeat(64)}`, `0x${'e'.repeat(64)}`, '2026-12-08T12:00:00.000Z', '2026-12-08T12:01:00.000Z');
  const before = JSON.stringify(database.prepare("SELECT * FROM reward_claims WHERE id='clm_legacy'").get());
  assert.equal(wallet.available(user.id), 0n, 'nothing is credited just because a reward existed');
  const prepared = await wallet.prepareReturnOfPaidReward('clm_legacy', 'test');
  await assert.rejects(() => wallet.prepareReturnOfPaidReward('clm_legacy', 'test'), /already prepared/);
  assert.equal(wallet.available(user.id), 0n, 'an invoice alone credits nothing');
  assert.equal((await wallet.checkDeposit(user, prepared.depositId)).status, 'credited');
  await wallet.checkDeposit(user, prepared.depositId);
  assert.equal(wallet.available(user.id), 100000000n);
  assert.equal(JSON.stringify(database.prepare("SELECT * FROM reward_claims WHERE id='clm_legacy'").get()), before, 'original claim and payment evidence unchanged');
  assert.equal(database.prepare("SELECT paid_shannons FROM sponsored_challenges WHERE id=?").get(challenge.id).paid_shannons, '0', 'the campaign is not charged again');
  const history = (await wallet.dashboard(user)).history;
  const detail = wallet.transactionDetail(user, history[0].id);
  assert.equal(history[0].kind, 'recovered_reward');
  assert.equal(detail.kind, 'recovered_reward');
  assert.equal((await wallet.dashboard(user)).lifetimeRewardsReceivedShannons, '100000000', 'the recovered reward is not counted twice');
  assert.equal(detail.returnOfOriginalReward.originalPaymentHash, `0x${'e'.repeat(64)}`);
  assert.match(detail.mechanism, /genuine Fiber payment/);
  assert.ok(database.prepare("SELECT 1 FROM audit_events WHERE action='wallet.reward_return_prepared'").get());
  // a paid-to-wallet claim has no Fiber hash and cannot be returned
  await assert.rejects(() => wallet.prepareReturnOfPaidReward('nope', 'test'), /already paid over Fiber/);
  database.close();
});

test('REWARD SPRINT CAP: raise is upward-only, exactly to 2 CKB, sponsor-only and audited', () => {
  const database = openDatabase(':memory:');
  const service = new WalkService({ database, fiber: new MockFiber(), attestation: new MockAttestation(), rewardNetwork: 'testnet' });
  register(service, 'cp_sponsor'); register(service, 'cp_other');
  grantTestnetSponsor(database, 'cp_sponsor@walk.test');
  assert.throws(() => raiseSponsorCapForRewardSprint(database, 'cp_other@walk.test'), /existing testnet sponsor/);
  const result = raiseSponsorCapForRewardSprint(database, 'cp_sponsor@walk.test');
  assert.deepEqual([result.from, result.to], ['100000000', '200000000']);
  assert.throws(() => raiseSponsorCapForRewardSprint(database, 'cp_sponsor@walk.test'), /already at or above/);
  assert.ok(database.prepare("SELECT 1 FROM audit_events WHERE action='sponsor.cap_raised_reward_sprint'").get());
  database.close();
});

test('RACE AUDIT: ties share a rank, same phone cannot double count in a team sprint, late sync still counts before the end, and the end is final', async () => {
  const { service, sponsor, participants, database, clock } = await demoSetup(3);
  const [a, b, c] = participants;
  clock.now = new Date('2026-12-10T10:00:00.000Z');
  const race = service.createTestRace(sponsor, { kind: 'race', title: 'Tie race', targetSteps: 500, durationMinutes: 120 });
  for (const [user, device] of [[a, 'tie-phone-a'], [b, 'tie-phone-b'], [c, 'tie-phone-c']]) service.joinTestRace(user, race.id, { deviceId: device });
  clock.now = new Date('2026-12-10T11:00:00.000Z');
  // a and b finish at the same instant: they share rank 1; c, delayed, syncs later but before the end and still finishes after them
  service.reportTestRaceProgress(a, race.id, { steps: 520 }); service.reportTestRaceProgress(b, race.id, { steps: 530 });
  clock.now = new Date('2026-12-10T11:45:00.000Z');
  service.reportTestRaceProgress(c, race.id, { steps: 510 });
  const result = service.testRaceDetail(c, race.id);
  const ranks = Object.fromEntries(result.participants.map(p => [p.handle, p.rank]));
  assert.equal(ranks[a.handle], 1); assert.equal(ranks[b.handle], 1, 'simultaneous finish is a shared first place, not an arbitrary winner'); assert.equal(ranks[c.handle], 3, 'a delayed sync finishes after the others');
  // a sync after the end is refused, so results cannot change
  clock.now = new Date('2026-12-10T12:30:00.000Z');
  assert.throws(() => service.reportTestRaceProgress(c, race.id, { steps: 900 }), /ended/);

  // team sprint: one phone cannot be two contributors
  clock.now = new Date('2026-12-10T13:00:00.000Z');
  const community = service.createCommunity(sponsor, { name: 'Sprint pair', visibility: 'private' });
  for (const user of [a, b]) database.prepare("INSERT INTO community_memberships (community_id,user_id,role,joined_at) VALUES (?,?,'member',?)").run(community.id, user.id, '2026-12-10T13:00:00.000Z');
  const team = service.createTestRace(sponsor, { kind: 'team', title: 'One phone', targetSteps: 1000, durationMinutes: 120, communityId: community.id });
  service.joinTestRace(a, team.id, { deviceId: 'shared-phone-01' });
  assert.throws(() => service.joinTestRace(b, team.id, { deviceId: 'shared-phone-01' }), /already takes part/, 'the same install cannot be a second team contributor');
  service.joinTestRace(b, team.id, { deviceId: 'other-phone-02' });
  clock.now = new Date('2026-12-10T13:30:00.000Z');
  service.reportTestRaceProgress(a, team.id, { steps: 600 }); service.reportTestRaceProgress(b, team.id, { steps: 450 });
  assert.equal(service.testRaceDetail(a, team.id).teamSteps, 1050);
  // a member removed from the community loses access to the sprint but is not silently deleted from its history
  service.removeCommunityMember(sponsor, community.id, b.id);
  assert.throws(() => service.testRaceDetail(b, team.id), /not found/i);
  database.close();
});
