import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignLifecycle, legacyPhase, rewardSummary } from '../src/campaign-lifecycle.mjs';

const base = { funding_status: 'confirmed', status: 'active', starts_on: '2026-12-12', ends_on: '2026-12-18', claim_deadline: '2026-12-25', closed_at: null, max_rewarded: 3 };
const life = (over = {}, ctx = {}) => campaignLifecycle({ challenge: { ...base, ...over }, today: '2026-12-11', placesTaken: 0, rewardRoom: true, ...ctx });

test('funded but not started is "upcoming", never "active"; places cannot be reserved early and the note says when joining opens', () => {
  const l = life();
  assert.equal(l.funding, 'funded'); assert.equal(l.state, 'upcoming'); assert.equal(l.canJoin, false);
  assert.match(l.joinNote, /cannot be reserved early.*2026-12-12/); assert.equal(legacyPhase(l), 'upcoming');
});

test('unfunded and awaiting-payment campaigns are not open', () => {
  assert.equal(life({ funding_status: 'pending', status: 'draft' }).state, 'awaiting_funding');
  assert.equal(life({ funding_status: 'pending', status: 'draft' }).funding, 'awaiting_payment');
  const dead = life({ funding_status: 'failed', status: 'cancelled' }); assert.equal(dead.state, 'cancelled'); assert.equal(dead.funding, 'unfunded');
});

test('open, full by places, and full by exhausted pool are different states with different reasons', () => {
  const day = { today: '2026-12-13' };
  const open = life({}, day); assert.equal(open.state, 'open'); assert.equal(open.canJoin, true);
  const full = life({}, { ...day, placesTaken: 3 }); assert.equal(full.state, 'full'); assert.equal(full.reason, 'places_full'); assert.equal(full.canJoin, false);
  const spent = life({ max_rewarded: null }, { ...day, rewardRoom: false }); assert.equal(spent.state, 'full'); assert.equal(spent.reason, 'pool_exhausted'); assert.match(spent.joinNote, /would not earn a reward/);
});

test('ended campaigns: claims still open, then completed, then closed; joining is never offered', () => {
  assert.equal(life({}, { today: '2026-12-20' }).state, 'ended_claims');
  assert.equal(life({}, { today: '2026-12-26' }).state, 'completed');
  assert.equal(life({ closed_at: '2026-12-27T00:00:00Z' }, { today: '2026-12-28' }).state, 'closed');
  for (const t of ['2026-12-20', '2026-12-26']) assert.equal(life({}, { today: t }).canJoin, false);
});

test('roles: the organizer sees organizer wording, a finisher sees "already earned", a participant is not offered Join again', () => {
  const day = { today: '2026-12-13' };
  assert.equal(life({}, { ...day, isSponsor: true }).role, 'organizer'); assert.equal(life({}, { ...day, isSponsor: true }).canJoin, false);
  assert.equal(life({}, { ...day, claimed: true }).role, 'completed_by_you'); assert.equal(life({}, { ...day, joined: true }).canJoin, false);
});

test('reward summaries never describe a ladder by its first step or the budget by a per-person amount', () => {
  const ladder = rewardSummary({ milestones: [{ target_steps: 100 }, { target_steps: 200 }, { target_steps: 300 }], mode: 'cumulative', maxPerPerson: '10000000' });
  assert.equal(ladder.kind, 'milestones'); assert.equal(ladder.count, 3); assert.equal(ladder.firstSteps, 100); assert.equal(ladder.finalSteps, 300);
  assert.equal(ladder.headline, '3 milestones · 100–300 steps'); assert.equal(ladder.cumulative, true);
  assert.equal(rewardSummary({ milestones: [], targetSteps: 300, rewardPerUser: '10000000' }).headline, '300 steps');
});
