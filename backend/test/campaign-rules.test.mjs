import assert from 'node:assert/strict';
import test from 'node:test';
import { claimableMilestones, fixedRewardSlots, planMilestones, sharedPoolShares } from '../src/campaign-rules.mjs';

const CKB = 100_000_000n;
test('fixed reward: slots follow the funded budget exactly and never over-promise', () => {
  const s = fixedRewardSlots({ budget: 100n * CKB, rewardPerUser: 2n * CKB });
  assert.equal(s.totalSlots, 50n); assert.equal(s.remainingSlots, 50n);
  const part = fixedRewardSlots({ budget: 101n * CKB, rewardPerUser: 2n * CKB, reserved: 4n * CKB, paid: 10n * CKB });
  assert.equal(part.totalSlots, 50n); assert.equal(part.remainingSlots, 43n); assert.equal(part.unallocatedRemainder, 1n * CKB);
  assert.equal(fixedRewardSlots({ budget: 3n * CKB, rewardPerUser: 2n * CKB, reserved: 2n * CKB }).remainingSlots, 0n);
});

test('milestones: the directive example (1+2+3+4 CKB, 20 participants) needs 200 CKB cumulative', () => {
  const milestones = [5000, 15000, 30000, 50000].map((t, i) => ({ targetSteps: t, rewardShannons: BigInt(i + 1) * CKB }));
  const plan = planMilestones({ milestones, cumulative: true, maxRewardedParticipants: 20, budget: 200n * CKB });
  assert.equal(plan.perParticipantMax, 10n * CKB); assert.equal(plan.maxLiability, 200n * CKB); assert.equal(plan.consistent, true);
  const short = planMilestones({ milestones, cumulative: true, maxRewardedParticipants: 20, budget: 150n * CKB });
  assert.equal(short.consistent, false); assert.equal(short.shortfall, 50n * CKB);
  const highest = planMilestones({ milestones, cumulative: false, maxRewardedParticipants: 20 });
  assert.equal(highest.maxLiability, 80n * CKB, 'highest-only: worst case is the biggest single reward');
});

test('milestones: invalid configurations are rejected', () => {
  const ok = [{ targetSteps: 1000, rewardShannons: CKB }];
  assert.throws(() => planMilestones({ milestones: [], cumulative: true, maxRewardedParticipants: 1 }), /between 1 and 10/);
  assert.throws(() => planMilestones({ milestones: [{ targetSteps: 1000, rewardShannons: CKB }, { targetSteps: 1000, rewardShannons: CKB }], cumulative: true, maxRewardedParticipants: 1 }), /increase/);
  assert.throws(() => planMilestones({ milestones: [{ targetSteps: 0, rewardShannons: CKB }], cumulative: true, maxRewardedParticipants: 1 }), /positive/);
  assert.throws(() => planMilestones({ milestones: [{ targetSteps: 5, rewardShannons: 0n }], cumulative: true, maxRewardedParticipants: 1 }), /greater than zero/);
  assert.throws(() => planMilestones({ milestones: ok, cumulative: true, maxRewardedParticipants: 0 }), /At least one/);
});

test('milestone claims: no double claims, and highest-only never pays lower tiers as well', () => {
  const milestones = [5000, 15000, 30000].map((t, i) => ({ target: t, reward: BigInt(i + 1) * CKB }));
  assert.deepEqual(claimableMilestones({ milestones, cumulative: true, steps: 4000 }), []);
  assert.deepEqual(claimableMilestones({ milestones, cumulative: true, steps: 16000 }).map(c => c.index), [0, 1]);
  assert.deepEqual(claimableMilestones({ milestones, cumulative: true, steps: 16000, claimed: [0] }).map(c => c.index), [1]);
  assert.deepEqual(claimableMilestones({ milestones, cumulative: true, steps: 99999, claimed: [0, 1, 2] }), []);
  const top = claimableMilestones({ milestones, cumulative: false, steps: 31000 });
  assert.deepEqual(top.map(c => [c.index, c.reward]), [[2, 3n * CKB]]);
  assert.deepEqual(claimableMilestones({ milestones, cumulative: false, steps: 31000, claimed: [2] }), [], 'nothing more once the one reward is taken');
  assert.deepEqual(claimableMilestones({ milestones, cumulative: false, steps: 31000, claimed: [0] }), [], 'a lower tier already paid blocks a second payout');
});

test('shared pool: exact rounding, never exceeds the pool', () => {
  const r = sharedPoolShares({ pool: 100n * CKB, qualified: 3 });
  assert.equal(r.share * 3n + r.remainder, 100n * CKB); assert.ok(r.distributed <= 100n * CKB); assert.equal(r.remainder, 1n);
  assert.equal(sharedPoolShares({ pool: 5n, qualified: 0 }).distributed, 0n);
});
