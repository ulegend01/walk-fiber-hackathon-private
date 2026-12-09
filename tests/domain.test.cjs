const assert = require('node:assert/strict');
const domain = require('../.domain-test-build/index.js');

const now = new Date(2026, 11, 5, 12);
const activity = [
  ['2026-12-05', 4000],
  ['2026-12-04', 9000],
  ['2026-12-03', 8000],
  ['2026-12-02', 1000],
].map(([localDate, steps]) => ({
  userId: 'u1',
  localDate,
  steps,
  source: 'health-connect',
  verification: 'verified',
  capturedAt: '2026-12-05T10:00:00.000Z',
}));

const profileResult = domain.validateProfileInput({
  handle: ' WALKER_1 ',
  displayName: ' Ada ',
  bio: ' Moving daily ',
  dailyStepGoal: 8000.4,
});
assert.equal(profileResult.valid, true);
assert.equal(profileResult.value.handle, 'walker_1');
assert.equal(profileResult.value.dailyStepGoal, 8000);

assert.deepEqual(domain.buildDashboardSnapshot(activity, 8000, now), {
  todaySteps: 4000,
  dailyGoal: 8000,
  dailyProgress: 0.5,
  sevenDaySteps: 22000,
  goalDays: 2,
  currentStreak: 2,
});

const profiles = [
  {
    id: 'u1', authSubjectId: 'auth1', handle: 'ada', displayName: 'Ada',
    bio: '', avatarUri: null, dailyStepGoal: 8000, createdAt: '', updatedAt: '',
  },
  {
    id: 'u2', authSubjectId: 'auth2', handle: 'bea', displayName: 'Bea',
    bio: '', avatarUri: null, dailyStepGoal: 8000, createdAt: '', updatedAt: '',
  },
];
const leaderboard = domain.buildLeaderboard(
  profiles,
  [...activity, { ...activity[0], userId: 'u2', steps: 30000 }],
  8000
);
assert.equal(leaderboard[0].userId, 'u2');
assert.equal(leaderboard[0].rank, 1);

const sponsored = {
  id: 'challenge-1',
  title: 'December movement',
  description: '',
  kind: 'sponsored',
  metric: 'steps-total',
  target: 20000,
  startsOn: '2026-12-01',
  endsOn: '2026-12-07',
  status: 'active',
  communityId: null,
  sponsor: {
    name: 'Example sponsor',
    fundingAmountShannons: '100000000',
    fundingStatus: 'confirmed',
    fundingTransactionHash: '0x' + 'a'.repeat(64),
  },
};
assert.equal(domain.calculateChallengeProgress(sponsored, activity, 8000), 22000);

const participation = {
  challengeId: sponsored.id,
  userId: 'u1',
  joinedAt: '',
  progress: 22000,
  completionStatus: 'completed',
  verification: 'verified',
};
const claim = domain.createEligibleRewardClaim({
  id: 'claim-1',
  challenge: sponsored,
  participation,
  amountShannons: '100000000',
  createdAt: '2026-12-05T10:00:00.000Z',
});
assert.equal(claim.status, 'eligible');
assert.equal(claim.fiberPaymentHash, null);

assert.throws(
  () => domain.createEligibleRewardClaim({
    id: 'claim-2',
    challenge: {
      ...sponsored,
      sponsor: { ...sponsored.sponsor, fundingStatus: 'pending' },
    },
    participation,
    amountShannons: '100000000',
    createdAt: '',
  }),
  /funding must be confirmed/
);

const paid = domain.markRewardPaid(
  { ...claim, status: 'paying' },
  '0x' + 'b'.repeat(64),
  '2026-12-05T11:00:00.000Z'
);
assert.equal(paid.status, 'paid');
assert.throws(() => domain.markRewardPaid(claim, 'simulated', ''), /paying state/);


const day = ms => new Date(ms).toISOString().slice(0, 10);
const rec = (id, start, end, count, method = 2, origin = 'com.example.tracker') => ({ metadata: { id, dataOrigin: origin, recordingMethod: method }, startTime: start, endTime: end, count });
const part = domain.partitionStepEvidence([
  rec('ok1', '2026-12-05T08:00:00Z', '2026-12-05T08:30:00Z', 900),
  rec('manual', '2026-12-05T09:00:00Z', '2026-12-05T09:30:00Z', 500, 3),
  rec('midnight', '2026-12-05T23:50:00Z', '2026-12-06T00:10:00Z', 300),
  rec('ovA', '2026-12-05T10:00:00Z', '2026-12-05T10:30:00Z', 600),
  rec('ovB', '2026-12-05T10:15:00Z', '2026-12-05T10:45:00Z', 600, 2, 'com.other.watch'),
  rec('inner', '2026-12-05T12:05:00Z', '2026-12-05T12:10:00Z', 50),
  rec('outer', '2026-12-05T12:00:00Z', '2026-12-05T12:30:00Z', 800),
  rec('ok2', '2026-12-05T14:00:00Z', '2026-12-05T14:20:00Z', 700),
], day);
assert.deepEqual(part.eligible.map(r => r.recordId), ['ok1', 'ok2']);
assert.deepEqual(Object.fromEntries(part.excluded.map(e => [e.record.recordId, e.reason])), {
  manual: 'manual-or-unknown', midnight: 'crosses-midnight', ovA: 'overlaps-other-record', ovB: 'overlaps-other-record',
  inner: 'overlaps-other-record', outer: 'overlaps-other-record',
});
assert.equal(part.eligible[0].count, 900);


const sel = domain.selectSingleSourceEvidence([
  ...[0, 1, 2].map(i => rec('fit' + i, '2026-12-05T08:0' + (i * 2) + ':00Z', '2026-12-05T08:0' + (i * 2 + 1) + ':00Z', 100 + i, 2, 'com.google.android.apps.fitness')),
  ...[0, 1, 2].map(i => rec('phone' + i, '2026-12-05T08:0' + (i * 2) + ':00Z', '2026-12-05T08:0' + (i * 2 + 1) + ':00Z', 110 + i, 2, 'com.android.healthconnect.phone.x')),
], day);
assert.equal(sel.chosenOrigin, 'com.android.healthconnect.phone.x');
assert.deepEqual(sel.eligible.map(r => r.recordId), ['phone0', 'phone1', 'phone2']);
assert.equal(sel.excluded.filter(e => e.reason === 'other-source').length, 3);
assert.equal(sel.eligible.reduce((n, r) => n + r.count, 0), 333);
const none = domain.selectSingleSourceEvidence([rec('m', '2026-12-05T08:00:00Z', '2026-12-05T08:10:00Z', 50, 3)], day);
assert.equal(none.chosenOrigin, null);
assert.equal(none.eligible.length, 0);

// Policy: platform sensor wins by rank even when another app reports far more steps.
const ranked = domain.selectSingleSourceEvidence([
  rec('sensor', '2026-12-05T08:00:00Z', '2026-12-05T08:10:00Z', 900, 2, 'com.android.healthconnect.phone.abc'),
  rec('fit', '2026-12-05T09:00:00Z', '2026-12-05T09:10:00Z', 5000, 2, 'com.google.android.apps.fitness'),
], day);
assert.equal(ranked.policy, 'platform-sensor-first-v1');
assert.equal(ranked.chosenOrigin, 'com.android.healthconnect.phone.abc');
assert.equal(ranked.eligible.length, 1);
// Falls back to another source only when the platform sensor has no unambiguous record at all.
const fallback = domain.selectSingleSourceEvidence([
  rec('sensor-manual', '2026-12-05T08:00:00Z', '2026-12-05T08:10:00Z', 900, 3, 'com.android.healthconnect.phone.abc'),
  rec('fitA', '2026-12-05T09:00:00Z', '2026-12-05T09:10:00Z', 500, 2, 'com.a.app'),
  rec('fitB', '2026-12-05T09:00:00Z', '2026-12-05T09:10:00Z', 700, 2, 'com.b.app'),
], day);
assert.equal(fallback.chosenOrigin, 'com.b.app');
console.log('Walk domain tests: 25 assertions passed');

// Invoice entry cleanup (paste / QR scan)
{
  const sample = 'fibt1000' + 'q'.repeat(60);
  assert.equal(domain.normalizePayoutInvoice(`  ${sample.slice(0, 30)}\n${sample.slice(30)} `).invoice, sample);
  assert.equal(domain.normalizePayoutInvoice(`fiber:${sample}`).invoice, sample);
  assert.match(domain.normalizePayoutInvoice('fibb1000' + 'q'.repeat(60)).error, /mainnet/);
  assert.match(domain.normalizePayoutInvoice('hello world').error, /does not look like/);
  assert.match(domain.normalizePayoutInvoice('   ').error, /Paste or scan/);
  assert.equal(domain.normalizePayoutInvoice('fibt1').error !== null, true);
  console.log('Invoice normalisation assertions passed');
}

// Activity insights, achievements and free challenges
{
  const d = domain;
  const totals = [['2026-12-01', 9000], ['2026-12-02', 8000], ['2026-12-03', 12000], ['2026-12-04', 3000], ['2026-12-05', 8500], ['2026-12-06', 8200], ['2026-12-07', 9000]].map(([localDate, steps]) => ({ localDate, steps }));
  assert.equal(d.addDays('2026-12-01', -1), '2026-11-30');
  assert.equal(d.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(d.currentStreak(totals, 8000, '2026-12-07'), 3);
  assert.equal(d.currentStreak(totals, 8000, '2026-12-08'), 3, 'an unfinished day does not break the streak');
  assert.equal(d.currentStreak(totals, 8000, '2026-12-09'), 0, 'a missed full day does');
  assert.equal(d.longestStreak(totals, 8000), 3);
  assert.equal(d.longestStreak(totals, 0), 0);
  const days = d.lastDays(totals, '2026-12-08', 9);
  assert.equal(days.length, 9); assert.equal(days[0].localDate, '2026-11-30'); assert.equal(days[0].steps, 0); assert.equal(days.at(-1).steps, 0);
  const s = d.summarize(d.lastDays(totals, '2026-12-07', 7), 8000);
  assert.deepEqual([s.total, s.average, s.goalDays, s.activeDays, s.best.steps], [57700, 8243, 6, 7, 12000]);
  assert.equal(d.summarize([], 8000).best, null);
  assert.equal(d.estimateDistanceKm(10000), 7.5); assert.equal(d.estimateKcal(10000), 400);
  const a = d.achievements(totals, 8000, '2026-12-07');
  const byId = Object.fromEntries(a.map(x => [x.id, x]));
  assert.equal(byId['first-goal'].earned, true); assert.equal(byId['streak-3'].earned, true); assert.equal(byId['streak-7'].earned, false);
  assert.equal(byId['big-day'].earned, true); assert.equal(byId['week-70k'].earned, false); assert.match(byId['week-70k'].hint, /12,300 steps to go/);
  const template = d.FREE_CHALLENGES.find(c => c.id === 'local-56000-seven-days');
  const p = d.freeChallengeProgress(template, '2026-12-01', totals, 8000, '2026-12-07');
  assert.equal(p.value, 57700); assert.equal(p.done, true); assert.equal(p.endsOn, '2026-12-07');
  const streak = d.freeChallengeProgress(d.FREE_CHALLENGES.find(c => c.kind === 'goal-streak'), '2026-12-01', totals, 8000, '2026-12-07');
  assert.equal(streak.value, 3); assert.equal(streak.done, false); assert.equal(streak.daysLeft, 7);
  const early = d.freeChallengeProgress(template, '2026-12-05', totals, 8000, '2026-12-07');
  assert.equal(early.value, 8500 + 8200 + 9000, 'steps before joining never count');
  const expired = d.freeChallengeProgress(template, '2026-11-01', totals, 8000, '2026-12-07');
  assert.equal(expired.expired, true);
  console.log('Insights assertions passed');
}
