import assert from 'node:assert/strict';
import test from 'node:test';

import { openDatabase } from '../src/database.mjs';
import { WalkService } from '../src/walk-service.mjs';

const fundingHash = `0x${'a'.repeat(64)}`;
const payoutHash = `0x${'b'.repeat(64)}`;

class MockFiber {
  constructor() { this.sent = 0; }
  async createFundingInvoice({ amountShannons }) {
    return { invoice_address: 'funding-invoice', invoice: { amount: `0x${BigInt(amountShannons).toString(16)}`, data: { payment_hash: fundingHash } } };
  }
  async getInvoice() { return { status: 'Paid' }; }
  async parseInvoice(invoice) {
    if (invoice !== 'reward-invoice') throw new Error('unknown invoice');
    return { invoice: { amount: '0x5f5e100', data: { payment_hash: payoutHash } } };
  }
  async getPayment() { throw new Error('not sent'); }
  async sendPayment() { this.sent += 1; return { payment_hash: payoutHash, status: 'Success', payment_preimage: `0x${'c'.repeat(64)}` }; }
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
  return service.syncActivity(user, { nonce, source: 'health-connect', days }, 'valid-attestation');
}

test('secure shared challenge and payout lifecycle', async () => {
  const database = openDatabase(':memory:');
  const fiber = new MockFiber();
  const service = new WalkService({ database, fiber, attestation: new MockAttestation(), now: () => new Date('2026-12-06T12:00:00.000Z') });
  const sponsorSession = register(service, 'sponsor');
  const walkerSession = register(service, 'walker');
  const secondSession = register(service, 'second');
  const adminSession = register(service, 'admin');
  database.prepare("UPDATE users SET role='sponsor' WHERE id=?").run(sponsorSession.user.id);
  database.prepare("UPDATE users SET role='admin' WHERE id=?").run(adminSession.user.id);
  const sponsor = service.authenticate(sponsorSession.token);
  const walker = service.authenticate(walkerSession.token);
  const second = service.authenticate(secondSession.token);
  const admin = service.authenticate(adminSession.token);

  const community = service.createCommunity(sponsor, { name: 'Morning Miles', description: 'Verified walkers' });
  assert.equal(community.visibility, 'private');
  assert.deepEqual(service.discoverCommunities(walker), []);
  const invite = service.createInvitation(sponsor, community.id, { maxUses: 2 });
  service.acceptInvitation(walker, invite.token);
  service.acceptInvitation(second, invite.token);
  assert.equal(service.listCommunities(walker).length, 1);

  await addActivity(service, walkerSession, [{ localDate: '2026-12-06', steps: 12000 }]);
  await addActivity(service, secondSession, [{ localDate: '2026-12-06', steps: 12000 }]);
  const board = service.leaderboard(walker, community.id, '2026-12-01', '2026-12-07');
  assert.equal(board.length, 3);
  assert.deepEqual(board.map(entry => entry.rank), [1, 2, 3]);
  assert.equal(board.filter(entry => entry.steps === 12000).length, 2);
  assert.equal(service.listCommunities(second)[0].member_count, 3);
  assert.equal(service.communityMembers(walker, community.id).length, 3);
  assert.throws(() => service.communityMembers(admin, community.id), /membership/i);
  const publicCircle = service.createCommunity(sponsor, { name: 'Open Morning Walkers', visibility: 'public' });
  assert.equal(service.discoverCommunities(walker).some(item => item.id === publicCircle.id), true);
  assert.throws(() => service.communityMembers(walker, publicCircle.id), /membership/i);
  assert.equal(service.joinPublicCommunity(walker, publicCircle.id).joined, true);
  assert.equal(service.communityMembers(walker, publicCircle.id).length, 2);

  const replayNonce = service.issueActivityNonce(walker).nonce;
  await service.syncActivity(walker, { nonce: replayNonce, source: 'health-connect', days: [{ localDate: '2026-12-05', steps: 1 }] }, 'valid-attestation');
  await assert.rejects(() => service.syncActivity(walker, { nonce: replayNonce, source: 'health-connect', days: [{ localDate: '2026-12-05', steps: 1 }] }, 'valid-attestation'), /nonce/i);
  const manualNonce = service.issueActivityNonce(walker).nonce;
  await assert.rejects(() => service.syncActivity(walker, { nonce: manualNonce, source: 'manual', days: [{ localDate: '2026-12-05', steps: 99999 }] }, 'valid-attestation'), /Health Connect/);

  let challenge = await service.createSponsoredChallenge(sponsor, {
    communityId: community.id, title: 'Twelve thousand today', description: 'One funded winner',
    targetSteps: 10000, startsOn: '2026-12-06', endsOn: '2026-12-06',
    rewardPerUser: '100000000', budgetShannons: '100000000',
  });
  assert.equal(challenge.funding_status, 'pending');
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
  service.joinChallenge(second, challenge.id);
  const walkerChallenge = service.listChallenges(walker).find(item => item.id === challenge.id);
  assert.equal(walkerChallenge.joined, 1);
  assert.equal(walkerChallenge.participant_count, 2);
  assert.equal(service.rewardEligibility(walker, challenge.id).eligible, true);

  const claim = await service.createRewardClaim(walker, challenge.id, { payoutInvoice: 'reward-invoice' });
  assert.equal(claim.status, 'queued');
  assert.equal(service.rewardEligibility(walker, challenge.id).claimStatus, 'queued');
  await assert.rejects(() => service.createRewardClaim(walker, challenge.id, { payoutInvoice: 'reward-invoice' }), /already claimed|already used/i);
  await assert.rejects(() => service.createRewardClaim(second, challenge.id, { payoutInvoice: 'reward-invoice' }), /budget is exhausted/i);
  await assert.rejects(() => service.processQueuedClaims(walker), /Administrator/);

  const paid = await service.processQueuedClaims(admin);
  assert.equal(paid[0].status, 'paid');
  assert.equal(fiber.sent, 1);
  assert.equal((await service.processQueuedClaims(admin)).length, 0);
  assert.equal(fiber.sent, 1);
});
