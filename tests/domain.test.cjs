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

console.log('Walk domain tests: 12 assertions passed');
