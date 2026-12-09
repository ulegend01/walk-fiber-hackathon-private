// Pure, exact-integer reward rules for sponsored campaigns. No I/O: everything here is deterministic and unit-tested.
// All amounts are BigInt shannons (1 CKB = 100,000,000 shannons).

export const MODELS = Object.freeze({
  FIXED_FIRST_COME: 'fixed-first-come', // every eligible finisher gets reward-per-user until the pool runs out (current live model)
  MILESTONES: 'milestones',             // several smaller rewards inside one programme
});

const toBig = (v, name) => { try { const n = BigInt(v); if (n < 0n) throw new Error(); return n; } catch { throw new RangeError(`${name} must be a non-negative whole number of shannons.`); } };

/** Fixed reward: how many guaranteed reward slots does this budget fund, and how many remain? */
export function fixedRewardSlots({ budget, rewardPerUser, reserved = 0n, paid = 0n }) {
  const b = toBig(budget, 'budget'), r = toBig(rewardPerUser, 'rewardPerUser'), res = toBig(reserved, 'reserved'), p = toBig(paid, 'paid');
  if (r <= 0n) throw new RangeError('rewardPerUser must be greater than zero.');
  const total = b / r;
  const remainingFunds = b - res - p;
  const remaining = remainingFunds < 0n ? 0n : remainingFunds / r;
  return { totalSlots: total, remainingSlots: remaining, unallocatedRemainder: b - total * r, remainingFunds: remainingFunds < 0n ? 0n : remainingFunds };
}

/** Validates a milestone list and returns the maximum liability for a given rewarded-participant capacity. */
export function planMilestones({ milestones, cumulative, maxRewardedParticipants, budget }) {
  if (!Array.isArray(milestones) || milestones.length < 1 || milestones.length > 10) throw new RangeError('Provide between 1 and 10 milestones.');
  const rows = milestones.map((m, i) => ({ index: i, title: String(m.title ?? `Milestone ${i + 1}`).slice(0, 60), target: Number(m.targetSteps), reward: toBig(m.rewardShannons, `milestone ${i + 1} reward`) }));
  for (let i = 0; i < rows.length; i += 1) {
    if (!Number.isInteger(rows[i].target) || rows[i].target <= 0) throw new RangeError(`Milestone ${i + 1} needs a positive whole step target.`);
    if (rows[i].reward <= 0n) throw new RangeError(`Milestone ${i + 1} needs a reward greater than zero.`);
    if (i > 0 && rows[i].target <= rows[i - 1].target) throw new RangeError('Milestone targets must increase.');
  }
  const capacity = BigInt(maxRewardedParticipants);
  if (capacity < 1n) throw new RangeError('At least one rewarded participant is required.');
  // Cumulative: finishing everything earns the sum. Highest-only: only the best milestone reached pays, so the worst case is the largest single reward.
  const perParticipantMax = cumulative ? rows.reduce((s, r) => s + r.reward, 0n) : rows.reduce((m, r) => (r.reward > m ? r.reward : m), 0n);
  const maxLiability = perParticipantMax * capacity;
  const out = { milestones: rows, cumulative: Boolean(cumulative), maxRewardedParticipants: capacity, perParticipantMax, maxLiability, requiredBudget: maxLiability };
  if (budget !== undefined && budget !== null) {
    const b = toBig(budget, 'budget');
    out.budget = b; out.shortfall = maxLiability > b ? maxLiability - b : 0n; out.consistent = maxLiability <= b;
  }
  return out;
}

/**
 * What can this participant claim right now? `claimed` is the set of milestone indexes already claimed (or reserved).
 * Cumulative: every reached, unclaimed milestone is claimable once. Highest-only: only the single highest reached milestone, and only if nothing was claimed yet.
 */
export function claimableMilestones({ milestones, cumulative, steps, claimed = [] }) {
  const done = new Set(claimed);
  const reached = milestones.map((m, i) => ({ i, m })).filter(({ m }) => steps >= m.target);
  if (!reached.length) return [];
  if (cumulative) return reached.filter(({ i }) => !done.has(i)).map(({ i, m }) => ({ index: i, reward: BigInt(m.reward) }));
  if (done.size > 0) return [];
  const top = reached[reached.length - 1];
  return [{ index: top.i, reward: BigInt(top.m.reward) }];
}

/** Shared pool: equal shares with exact integer rounding. The remainder stays in the pool (never over-distributes). */
export function sharedPoolShares({ pool, qualified }) {
  const p = toBig(pool, 'pool'); const n = BigInt(qualified);
  if (n < 1n) return { share: 0n, distributed: 0n, remainder: p };
  const share = p / n;
  return { share, distributed: share * n, remainder: p - share * n };
}
