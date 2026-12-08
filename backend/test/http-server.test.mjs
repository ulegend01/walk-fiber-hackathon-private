import assert from 'node:assert/strict';
import test from 'node:test';

import { createHttpServer } from '../src/http-server.mjs';
import { openDatabase } from '../src/database.mjs';
import { grantTestnetSponsor } from '../src/sponsor-provisioning.mjs';
import { WalkService } from '../src/walk-service.mjs';

class FiberForRoutes {
  async createFundingInvoice({ amountShannons }) { return { invoice_address: 'route-funding-invoice', invoice: { currency: 'Fibt', amount: `0x${BigInt(amountShannons).toString(16)}`, data: { payment_hash: `0x${'d'.repeat(64)}` } } }; }
  async getInvoice() { return { status: 'Paid' }; }
}
class AttestationForRoutes { async verify() { throw new Error('No activity should be accepted in this route check.'); } }

test('authenticated HTTP routes keep private groups private and expose safe challenge details', async t => {
  const database = openDatabase(':memory:');
  const service = new WalkService({ database, fiber: new FiberForRoutes(), attestation: new AttestationForRoutes(), rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => new Date('2026-12-07T12:00:00.000Z') });
  const server = createHttpServer({ service });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); database.close(); });
  const address = server.address();
  const base = `http://127.0.0.1:${address.port}`;

  async function request(path, token, body, method = 'GET') {
    const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, value: await response.json().catch(() => null) };
  }
  const sponsorResponse = await request('/v1/auth/register', null, { email: 'sponsor@walk.test', password: 'route-test-password', displayName: 'Sponsor', handle: 'sponsor_http', role: 'admin' }, 'POST');
  const walkerResponse = await request('/v1/auth/register', null, { email: 'walker@walk.test', password: 'route-test-password', displayName: 'Walker', handle: 'walker_http', role: 'sponsor' }, 'POST');
  const sponsorToken = sponsorResponse.value.token; const walkerToken = walkerResponse.value.token;
  assert.equal(sponsorResponse.value.user.role, 'user');
  assert.equal(walkerResponse.value.user.role, 'user');
  grantTestnetSponsor(database, 'sponsor@walk.test');

  const privateGroup = await request('/v1/communities', sponsorToken, { name: 'Private HTTP Circle' }, 'POST');
  const privateDiscovery = await request('/v1/community-discovery', walkerToken);
  assert.equal(privateDiscovery.value.communities.length, 0);
  assert.equal((await request(`/v1/communities/${privateGroup.value.id}`, walkerToken)).status, 404);

  const publicGroup = await request('/v1/communities', sponsorToken, { name: 'Public HTTP Circle', visibility: 'public' }, 'POST');
  assert.equal((await request('/v1/community-discovery', walkerToken)).value.communities.length, 1);
  assert.equal((await request(`/v1/communities/${publicGroup.value.id}/members`, walkerToken)).status, 403);
  const joined = await request(`/v1/communities/${publicGroup.value.id}/join`, walkerToken, {}, 'POST');
  assert.equal(joined.status, 200);
  assert.equal((await request(`/v1/communities/${publicGroup.value.id}/members`, walkerToken)).value.members.length, 2);

  const challenge = await request('/v1/sponsor/challenges', sponsorToken, {
    title: 'HTTP challenge', description: 'Route integration', targetSteps: 10000,
    startsOn: '2026-12-07', endsOn: '2026-12-14', rewardPerUser: '100000000', budgetShannons: '100000000',
  }, 'POST');
  assert.equal(challenge.status, 201);
  const confirmed = await request(`/v1/challenges/${challenge.value.id}/verify-funding`, sponsorToken, {}, 'POST');
  assert.equal(confirmed.value.funding_status, 'confirmed');
  const walkerList = await request('/v1/challenges', walkerToken);
  assert.equal(walkerList.value.challenges.length, 1);
  assert.equal('funding_invoice' in walkerList.value.challenges[0], false);
  assert.equal('funding_payment_hash' in walkerList.value.challenges[0], false);
  const detail = await request(`/v1/challenges/${challenge.value.id}`, walkerToken);
  assert.equal(detail.value.challenge.phase, 'active');
  assert.equal(detail.value.challenge.participant_count, 0);
  assert.equal('funding_invoice' in detail.value.challenge, false);
  assert.equal((await request(`/v1/challenges/${challenge.value.id}/join`, walkerToken, {}, 'POST')).status, 200);
  assert.equal((await request(`/v1/challenges/${challenge.value.id}/eligibility`, walkerToken)).value.eligible, false);
  const participants = await request(`/v1/challenges/${challenge.value.id}/participants`, walkerToken);
  assert.equal(participants.value.participants.length, 1);
  assert.equal(participants.value.participants[0].verified_steps, 0);
  assert.equal((await request(`/v1/challenges/${challenge.value.id}/participants`, sponsorToken)).status, 200);
  assert.equal((await request('/v1/admin/payouts/process', walkerToken, {}, 'POST')).status, 404);
});
