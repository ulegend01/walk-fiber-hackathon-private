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

// Activity insights, history navigation, records, achievements and free challenges
{
  const d = domain;
  const totals = [['2026-12-01', 9000], ['2026-12-02', 8000], ['2026-12-03', 12000], ['2026-12-04', 3000], ['2026-12-05', 8500], ['2026-12-06', 8200], ['2026-12-07', 9000]].map(([localDate, steps]) => ({ localDate, steps }));

  // calendar arithmetic: month lengths, leap years, year boundaries
  assert.equal(d.addDays('2026-12-01', -1), '2026-11-30'); assert.equal(d.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(d.daysInMonth(2024, 2), 29); assert.equal(d.daysInMonth(2026, 2), 28); assert.equal(d.daysInMonth(2026, 4), 30); assert.equal(d.daysInMonth(2026, 12), 31);
  assert.equal(d.monthEnd('2024-02-10'), '2024-02-29'); assert.equal(d.monthEnd('2026-02-10'), '2026-02-28');
  assert.equal(d.shiftMonth('2026-01-15', -1), '2025-12-01'); assert.equal(d.shiftMonth('2026-12-15', 1), '2027-01-01'); assert.equal(d.shiftMonth('2026-03-31', -1), '2026-02-01');
  assert.equal(d.weekStart('2026-12-09'), '2026-12-07', 'Wednesday belongs to the week starting Monday 7 Dec');
  assert.equal(d.weekStart('2026-12-06'), '2026-11-30', 'Sunday belongs to the previous Monday');
  assert.deepEqual(d.periodRange('week', '2026-12-09'), { from: '2026-12-07', to: '2026-12-13' });
  assert.deepEqual(d.periodRange('month', '2026-02-14'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(d.periodRange('year', '2026-06-01'), { from: '2026-01-01', to: '2026-12-31' });
  assert.equal(d.shiftPeriod('week', '2026-12-09', -1), '2026-12-02'); assert.equal(d.shiftPeriod('year', '2026-06-01', -1), '2025-01-01'); assert.equal(d.shiftPeriod('day', '2026-03-01', -1), '2026-02-28');
  assert.equal(d.daysBetween('2026-12-01', '2026-12-09'), 8);

  // missing data is not zero
  const week = d.daysInRange(totals, '2026-12-07', '2026-12-13', '2026-12-09');
  assert.equal(week.length, 7); assert.equal(week[0].recorded, true); assert.equal(week[1].recorded, false); assert.equal(week[3].future, true); assert.equal(week[2].future, false);
  const s = d.summarize(d.lastDays(totals, '2026-12-09', 9), 8000);
  assert.equal(s.knownDays, 7, 'two unsynced days are not counted as zero-step days');
  assert.deepEqual([s.total, s.average, s.goalDays, s.best.steps], [57700, 8243, 6, 12000]);
  assert.equal(d.summarize([], 8000).best, null);

  // calendar grid
  const grid = d.monthGrid(totals, '2026-12-15', '2026-12-09');
  assert.equal(grid.cells.length, 31); assert.equal(grid.leading, 1, '1 Dec 2026 is a Tuesday so one Monday blank precedes it');
  assert.equal(d.monthGrid([], '2024-02-01', '2026-12-09').cells.length, 29);

  // yearly view never fabricates months
  const months = d.yearMonths(totals, 2026);
  assert.equal(months[11].total, 57700); assert.equal(months[11].coveredDays, 7); assert.equal(months[10].total, null); assert.equal(months[0].average, null);

  // streaks, with per-day goals preserved
  assert.equal(d.currentStreak(totals, 8000, '2026-12-07'), 3);
  assert.equal(d.currentStreak(totals, 8000, '2026-12-08'), 3, 'an unfinished day does not break the streak');
  assert.equal(d.currentStreak(totals, 8000, '2026-12-09'), 0, 'a missed full day does');
  assert.equal(d.longestStreak(totals, 8000), 3); assert.equal(d.longestStreak(totals, 0), 0);
  const withGoals = totals.map(t => ({ ...t, goal: 12000 })); // goal was 12,000 back then
  assert.equal(d.longestStreak(withGoals, 2000), 1, 'earlier days keep their own, higher goal even if the current goal is lowered (only the 12,000 day met it)');
  assert.equal(d.longestStreak(totals, 2000), 7, 'days without a stored goal fall back to the current goal');

  // comparisons
  assert.equal(d.changeVersus(110, 100), 10); assert.equal(d.changeVersus(90, 100), -10); assert.equal(d.changeVersus(5, 0), null); assert.equal(d.changeVersus(5, null), null);
  assert.equal(d.estimateDistanceKm(10000), 7.5); assert.equal(d.estimateKcal(10000), 400);

  // records say what they cover, and skip partial periods
  const r = d.personalRecords(totals, 8000);
  assert.deepEqual(r.coverage, { from: '2026-12-01', to: '2026-12-07', days: 7, recordedFrom: '2026-12-01', recordedDays: 7, emptyBeforeRecorded: 0 });
  assert.deepEqual(r.bestDay, { localDate: '2026-12-03', steps: 12000 });
  assert.equal(r.bestWeek, null, 'one partial week is not a weekly record');
  assert.equal(r.bestMonth, null, 'a month is only a record when fully covered');
  assert.equal(r.longestStreak, 3); assert.equal(r.totalSteps, 57700);
  const longHistory = Array.from({ length: 60 }, (_, i) => ({ localDate: d.addDays('2026-10-01', i), steps: 1000 + i }));
  const lr = d.personalRecords(longHistory, 500);
  assert.equal(lr.bestMonth.month, '2026-10', 'a fully covered month can be a record'); assert.ok(lr.bestWeek.steps > 0);
  assert.equal(d.personalRecords([], 8000).coverage, null);

  // achievements
  const ach = Object.fromEntries(d.achievements({ totals, goal: 8000, today: '2026-12-07' }).map(x => [x.id, x]));
  assert.equal(ach['first-walk'].earned, true); assert.equal(ach['day-10k'].earned, true); assert.equal(ach['day-20k'].earned, false);
  assert.match(ach['day-20k'].hint, /8,000 steps to go/); assert.equal(ach['streak-3'].earned, true); assert.equal(ach['streak-7'].earned, false);
  assert.equal(ach['first-community'].earned, false);
  const social = Object.fromEntries(d.achievements({ totals, goal: 8000, today: '2026-12-07', communitiesJoined: 1, challengesCompleted: 1, rewardsReceived: 1 }).map(x => [x.id, x]));
  assert.equal(social['first-community'].earned, true); assert.equal(social['first-reward'].earned, true); assert.equal(social['first-sponsored'].earned, false);

  // free challenges
  const template = d.FREE_CHALLENGES.find(c => c.id === 'local-56000-seven-days');
  const p = d.freeChallengeProgress(template, '2026-12-01', totals, 8000, '2026-12-07');
  assert.equal(p.value, 57700); assert.equal(p.done, true); assert.equal(p.endsOn, '2026-12-07');
  const streak = d.freeChallengeProgress(d.FREE_CHALLENGES.find(c => c.kind === 'goal-streak'), '2026-12-01', totals, 8000, '2026-12-07');
  assert.equal(streak.value, 3); assert.equal(streak.done, false); assert.equal(streak.daysLeft, 7);
  assert.equal(d.freeChallengeProgress(template, '2026-12-05', totals, 8000, '2026-12-07').value, 8500 + 8200 + 9000, 'steps before joining never count');
  assert.equal(d.freeChallengeProgress(template, '2026-11-01', totals, 8000, '2026-12-07').expired, true);
  console.log('Insights assertions passed');
}

// Short test challenges
{
  const d = domain; const t = d.TEST_CHALLENGES[0]; const start = 1_000_000;
  assert.equal(d.testAttemptStatus(t, start, 40, start + 60_000).state, 'active');
  assert.equal(d.testAttemptStatus(t, start, 100, start + 60_000).state, 'completed');
  assert.equal(d.testAttemptStatus(t, start, 99, start + 30 * 60_000).state, 'expired', 'ends exactly at the deadline');
  assert.equal(d.testAttemptStatus(t, start, 100, start + 29 * 60_000).state, 'completed');
  assert.equal(d.testAttemptStatus(t, start, 99, start + 29 * 60_000).remainingMs, 60_000);
  assert.equal(d.testAttemptStatus(t, start, 500, start).fraction, 1, 'progress never exceeds 100%');
  assert.ok(d.TEST_CHALLENGES.every(x => x.id.startsWith('test-')));
  console.log('Test-challenge assertions passed');
}

// Sharing account binding
{
  const d = domain;
  assert.equal(d.sharingAccess(null, 'u1'), 'bind', 'first account to opt in claims the phone history');
  assert.equal(d.sharingAccess('u1', 'u1'), 'ok');
  assert.equal(d.sharingAccess('u1', 'u2'), 'blocked', 'a different account on the same phone cannot upload it');
  console.log('Sharing-binding assertions passed');
}

{
  const d = domain;
  const days = [['2026-12-01', 0], ['2026-12-02', 3000], ['2026-12-03', 6000], ['2026-12-04', 2500], ['2026-12-05', 25000], ['2026-12-06', 2500], ['2026-12-07', 2500]].map(([localDate, steps]) => ({ localDate, steps }));
  const dates = d.achievementDates(days, 2000);
  assert.equal(dates['first-walk'], '2026-12-02', 'first day with steps, not today');
  assert.equal(dates['day-5k'], '2026-12-03');
  assert.equal(dates['day-10k'], '2026-12-05');
  assert.equal(dates['day-20k'], '2026-12-05');
  assert.equal(dates['first-goal'], '2026-12-02');
  assert.equal(dates['streak-3'], '2026-12-04');
  assert.equal(dates['streak-7'], undefined, 'six days is not seven');
  assert.equal(dates['lifetime-100k'], undefined);
  console.log('Achievement date assertions passed');
}

{
  const epoch = domain.createAccountEpoch();
  const started = epoch.current();
  assert.equal(epoch.isStale(started), false);
  epoch.bump(); // account switched while a read was in flight
  assert.equal(epoch.isStale(started), true, 'a response that began under the previous account is stale');
  const second = epoch.current(); epoch.bump(); epoch.bump();
  assert.equal(epoch.isStale(second), true, 'rapid switching keeps invalidating older requests');
  assert.equal(epoch.isStale(epoch.current()), false, 'a request started after the last switch is valid');
  console.log('Account epoch assertions passed');
}

{ // 'theme text colours keep WCAG AA contrast (4.5:1) on the light surfaces they are used on'
  const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'theme.ts'), 'utf8');
  const token = name => src.match(new RegExp(`${name}: '(#[0-9A-Fa-f]{6})'`))[1];
  for (const text of ['muted', 'moss', 'danger', 'warning', 'ink', 'forest']) for (const surface of ['background', 'card', 'sand']) {
    assert.ok(ratio(token(text), token(surface)) >= 4.5, `${text} on ${surface} is ${ratio(token(text), token(surface)).toFixed(2)}`);
  }
  assert.ok(ratio('#FFFFFF', token('forest')) >= 7 && ratio(token('lime'), token('forest')) >= 7, 'light text on forest cards');
  console.log("Contrast assertions passed");
}

{ // free challenge lifecycle: one status model for list, detail and counts
  const T = id => domain.FREE_CHALLENGES.find(item => item.id === id);
  const days = rows => rows.map(([localDate, steps, goal]) => ({ localDate, steps, goal: goal ?? 8000 }));
  const history = days([['2026-12-05', 9000], ['2026-12-06', 9000], ['2026-12-07', 9000], ['2026-12-08', 9000], ['2026-12-09', 9000], ['2026-12-10', 13643]]);
  const month = domain.freeChallengeProgress(T('local-250k-month'), '2026-12-10', history, 8000, '2026-12-10');
  assert.equal(month.value, 13643, 'joined today: only today counts, earlier history is excluded');
  const week = domain.freeChallengeProgress(T('local-56000-seven-days'), '2026-12-08', history, 8000, '2026-12-10');
  assert.equal(week.value, 9000 + 9000 + 13643, 'joined on the 8th: the 8th (whole join day) onward counts');
  assert.equal(week.state, 'active'); assert.equal(week.unit, 'steps'); assert.equal(week.remaining, 56000 - 31643);
  const big = domain.freeChallengeProgress(T('local-10k-day'), '2026-12-10', history, 8000, '2026-12-10');
  assert.equal(big.state, 'completed'); assert.equal(big.completedOn, '2026-12-10'); assert.equal(big.fraction, 1);
  const bigLater = domain.freeChallengeProgress(T('local-10k-day'), '2026-12-10', history, 8000, '2026-12-30');
  assert.equal(bigLater.state, 'completed', 'completion persists after the window closes');
  const streak = domain.freeChallengeProgress(T('local-streak-5'), '2026-12-05', history, 8000, '2026-12-10');
  assert.equal(streak.unit, 'days'); assert.equal(streak.value, 6); assert.equal(streak.state, 'completed'); assert.equal(streak.completedOn, '2026-12-09');
  const missed = domain.freeChallengeProgress(T('local-streak-5'), '2026-12-05', days([['2026-12-05', 9000], ['2026-12-06', 9000], ['2026-12-07', 100], ['2026-12-08', 9000], ['2026-12-09', 9000]]), 8000, '2026-12-10');
  assert.equal(missed.value, 2, 'a missed day breaks the run; the best run in the window is shown'); assert.equal(missed.state, 'active');
  const oldGoalDay = domain.freeChallengeProgress(T('local-streak-5'), '2026-12-05', days([['2026-12-05', 5000, 5000], ['2026-12-06', 5000, 5000]]), 9000, '2026-12-10');
  assert.equal(oldGoalDay.value, 2, 'each day is judged against the goal recorded that day, not today’s goal');
  const expired = domain.freeChallengeProgress(T('local-56000-seven-days'), '2026-11-01', days([['2026-11-02', 1000]]), 8000, '2026-12-10');
  assert.equal(expired.state, 'expired'); assert.equal(expired.completedOn, null);
  console.log('Free challenge lifecycle assertions passed');
}

{ // FITNESS AUDIT: one dataset must give the same answers on Home, Activity, Profile, achievements and challenges.
  const goal = 8000;
  const totals = [
    ['2026-11-20', 9000, 8000], ['2026-11-21', 9500, 8000], ['2026-11-22', 3000, 8000], ['2026-11-23', 8100, 8000], ['2026-11-24', 8200, 8000], ['2026-11-25', 8300, 8000],
    // the goal was raised to 10,000 on 26 Nov: earlier days must keep 8,000
    ['2026-11-26', 9000, 10000], ['2026-11-27', 10500, 10000], ['2026-11-28', 12000, 10000],
  ].map(([localDate, steps, g]) => ({ localDate, steps, goal: g }));
  const today = '2026-11-28';
  const longest = domain.longestStreak(totals, 10000);
  assert.equal(longest, 3, 'the 23-25 Nov run (8,100+ against an 8,000 goal) then 26 Nov falls short of the new 10,000, so it ends at 3; 27 and 28 Nov make a run of 2');
  assert.equal(domain.currentStreak(totals, 10000, today), 2, 'current streak is the run ending today: 27 and 28 Nov');
  const rec = domain.personalRecords(totals, 10000);
  assert.equal(rec.longestStreak, longest, 'Profile records and the streak primitive agree');
  assert.equal(rec.goalDays, totals.filter(d => d.steps >= d.goal).length, 'goal days honour each day\'s own goal');
  const dates = domain.achievementDates(totals, 10000);
  assert.equal(dates['streak-3'], '2026-11-25', 'achievement date is the day the run reached three');
  const ach = Object.fromEntries(domain.achievements({ totals, goal: 10000, today }).map(a => [a.id, a]));
  assert.equal(ach['streak-3'].earned, true); assert.equal(ach['streak-7'].earned, false);
  // Period totals add up the same way everywhere.
  const week = domain.daysInRange(totals, domain.periodRange('week', today).from, domain.periodRange('week', today).to, today);
  assert.equal(week.filter(d => !d.future).reduce((s, d) => s + d.steps, 0), 8100 + 8200 + 8300 + 9000 + 10500 + 12000, 'week 23-29 Nov includes only recorded days up to today');
}

{ // Missing data versus zero: Health Connect's null aggregate becomes 0 in the wrapper, so dataOrigins is the proof of data.
  const rows = [['2026-11-10', 0, false], ['2026-11-11', 0, false], ['2026-11-12', 0, true], ['2026-11-13', 1200, true], ['2026-11-14', 0, false]].map(([localDate, steps, hasData]) => ({ localDate, steps, hasData }));
  const plan = domain.classifyDays(rows, new Set(['2026-11-11', '2026-11-13']));
  assert.deepEqual(plan.store.map(r => r.localDate), ['2026-11-12', '2026-11-13'], 'only days with contributing records are stored; a recorded zero is kept, no-data days are not');
  assert.deepEqual(plan.clear, ['2026-11-11'], 'a stored day whose records vanished returns to no data');
  const sum = domain.summarize([{ localDate: 'a', steps: 1000, recorded: true }, { localDate: 'b', steps: 0, recorded: false }, { localDate: 'c', steps: 3000, recorded: true }], 8000);
  assert.equal(sum.average, 2000, 'a missing day is not averaged as zero'); assert.equal(sum.knownDays, 2);
  const ym = domain.yearMonths([{ localDate: '2026-03-02', steps: 4000 }], 2026); assert.equal(ym[0].total, null, 'a month with no data is null, not zero'); assert.equal(ym[2].total, 4000);
  assert.equal(domain.estimateDistanceKm(10000), 7.5); assert.equal(domain.estimateKcal(10000), 400);
  console.log('Fitness audit assertions passed');
}

(async () => { // SYNC GATE: queued follow-up runs once, never loops, failures release the gate.
  const calls = []; let release; let fail = false; let clock = 0;
  const gate = domain.createSyncGate(async access => { calls.push(access); if (fail) throw new Error('hc down'); await new Promise(r => { release = r; }); }, () => clock);
  const first = gate.request(false, false);
  assert.equal(await gate.request(false, true), 'skipped', 'automatic request during a sync is covered by it');
  assert.equal(await gate.request(true, false), 'queued'); assert.equal(await gate.request(false, false), 'queued', 'several manual requests collapse into one follow-up');
  release(); await new Promise(r => setImmediate(r)); release(); await first;
  assert.deepEqual(calls, [false, true], 'the follow-up ran once and kept the permission request');
  assert.equal(gate.busy, false);
  fail = true; await gate.request(false, false); assert.equal(gate.busy, false, 'a failing sync releases the gate');
  assert.equal(await gate.request(false, true), 'ran'); clock = 10; assert.equal(await gate.request(false, true), 'skipped', 'automatic runs are rate limited'); clock = 70000; assert.equal(await gate.request(false, true), 'ran');
  console.log('Sync gate assertions passed');
})().catch(e => { console.error(e); process.exit(1); });

{ // INPUT NORMALISATION: a stray space must never block someone; passwords are never altered.
  assert.equal(domain.normalizeEmail('  Sly@Example.COM '), 'sly@example.com');
  assert.equal(domain.normalizeHandle(' @Sly_Walker '), 'sly_walker');
  assert.equal(domain.normalizeCode(' abc def\n123 '), 'abcdef123');
  assert.equal(domain.authProblem('register', { email: 'a@b.co ', password: 'abcdefghij', displayName: ' Sly ', handle: ' sly_1 ' }), null, 'trailing spaces are normalised, not rejected');
  assert.match(domain.authProblem('register', { email: 'nope', password: 'abcdefghij', displayName: 'Sly', handle: 'sly' }), /email/i);
  assert.match(domain.authProblem('register', { email: 'a@b.co', password: 'short', displayName: 'Sly', handle: 'sly' }), /10 characters/);
  assert.match(domain.authProblem('register', { email: 'a@b.co', password: 'abcdefghij', displayName: 'Sly', handle: 'Bad Name' }), /username/);
  assert.equal(domain.authProblem('login', { email: 'a@b.co', password: ' spaced pass ' }), null, 'a login password with spaces is accepted untouched');
  console.log('Input normalisation assertions passed');
}
