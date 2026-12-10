/**
 * Pure activity insights built only from the user's own stored daily step totals.
 * Nothing here invents data. A day with no stored row is "no data" (distinct from a recorded 0), and
 * distance/energy are labelled estimates derived from steps. Each day keeps the goal that applied on
 * that day, so changing today's goal never rewrites earlier achievements.
 */
export type DayTotal = { localDate: string; steps: number; goal?: number | null };

export function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function addDays(key: string, delta: number) {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() + delta);
  return dateKey(date);
}

export function daysBetween(from: string, to: string) {
  return Math.round((new Date(`${to}T12:00:00`).getTime() - new Date(`${from}T12:00:00`).getTime()) / 86400000);
}

const goalOf = (day: DayTotal, fallback: number) => (day.goal && day.goal > 0 ? day.goal : fallback);
const metGoal = (day: DayTotal, fallback: number) => fallback > 0 && day.steps >= goalOf(day, fallback);

/** The last `count` days ending at `today`, oldest first. `recorded` is false where nothing is stored. */
export function lastDays(totals: readonly DayTotal[], today: string, count: number) {
  const byDate = new Map(totals.map(row => [row.localDate, row]));
  return Array.from({ length: count }, (_, index) => {
    const localDate = addDays(today, index - (count - 1));
    const row = byDate.get(localDate);
    return { localDate, steps: row?.steps ?? 0, goal: row?.goal ?? null, recorded: Boolean(row) };
  });
}

export function currentStreak(totals: readonly DayTotal[], goal: number, today: string) {
  const byDate = new Map(totals.map(row => [row.localDate, row]));
  const met = (key: string) => { const row = byDate.get(key); return Boolean(row) && metGoal(row!, goal); };
  // Today still counts when the goal is met; otherwise it simply has not broken the streak yet.
  let cursor = met(today) ? today : addDays(today, -1);
  let streak = 0;
  while (met(cursor)) { streak += 1; cursor = addDays(cursor, -1); }
  return streak;
}

export function longestStreak(totals: readonly DayTotal[], goal: number) {
  const met = new Set(totals.filter(row => metGoal(row, goal)).map(row => row.localDate));
  let best = 0;
  for (const date of met) {
    if (met.has(addDays(date, -1))) continue; // only start counting at the beginning of a run
    let length = 0; let cursor = date;
    while (met.has(cursor)) { length += 1; cursor = addDays(cursor, 1); }
    best = Math.max(best, length);
  }
  return best;
}

export function summarize(days: readonly (DayTotal & { recorded?: boolean })[], goal: number) {
  const known = days.filter(day => day.recorded !== false);
  const total = known.reduce((sum, day) => sum + day.steps, 0);
  const best = known.reduce<DayTotal | null>((top, day) => (!top || day.steps > top.steps ? day : top), null);
  return {
    total,
    knownDays: known.length,
    // The average only uses days with stored data; a missing day is not a day of zero steps.
    average: known.length ? Math.round(total / known.length) : 0,
    best: best && best.steps > 0 ? best : null,
    goalDays: known.filter(day => metGoal(day, goal)).length,
    activeDays: known.filter(day => day.steps > 0).length,
  };
}

/**
 * Health Connect's native aggregate returns null when no record contributed, and the React Native wrapper turns that null into 0.
 * The one reliable signal is `dataOrigins`: empty means no record contributed ("no data"); non-empty with 0 steps means records exist
 * and genuinely total zero. A day is therefore stored only when `hasData`. A day Walk had stored that now reports no data (record deleted,
 * source removed) is cleared back to "no data" instead of keeping stale steps or inventing a zero.
 */
export function classifyDays(rows: readonly { localDate: string; steps: number; hasData: boolean }[], alreadyStored: ReadonlySet<string>) {
  return {
    store: rows.filter(row => row.hasData).map(row => ({ localDate: row.localDate, steps: row.steps })),
    clear: rows.filter(row => !row.hasData && alreadyStored.has(row.localDate)).map(row => row.localDate),
  };
}

/** Rough estimates only: 0.75 m per step and about 40 kcal per 1,000 steps. Always show them as estimates. */
export function estimateDistanceKm(steps: number) { return Math.round(steps * 0.75) / 1000; }
export function estimateKcal(steps: number) { return Math.round(steps * 0.04); }

// ---------- periods and navigation ----------

export type PeriodKind = 'day' | 'week' | 'month' | 'year';

/** Monday-based weeks, matching most walking apps outside the US. */
export function weekStart(key: string) {
  const day = new Date(`${key}T12:00:00`).getDay(); // 0 = Sunday
  return addDays(key, -((day + 6) % 7));
}

export function monthStart(key: string) { return `${key.slice(0, 7)}-01`; }

export function daysInMonth(year: number, month1: number) { return new Date(year, month1, 0).getDate(); }

export function monthEnd(key: string) {
  const [year, month] = key.split('-').map(Number);
  return `${key.slice(0, 7)}-${String(daysInMonth(year, month)).padStart(2, '0')}`;
}

export function shiftMonth(key: string, delta: number) {
  const [year, month] = key.split('-').map(Number);
  const target = new Date(year, month - 1 + delta, 1);
  return dateKey(target);
}

export function periodRange(kind: PeriodKind, anchor: string) {
  if (kind === 'day') return { from: anchor, to: anchor };
  if (kind === 'week') { const from = weekStart(anchor); return { from, to: addDays(from, 6) }; }
  if (kind === 'month') return { from: monthStart(anchor), to: monthEnd(anchor) };
  return { from: `${anchor.slice(0, 4)}-01-01`, to: `${anchor.slice(0, 4)}-12-31` };
}

export function shiftPeriod(kind: PeriodKind, anchor: string, delta: number) {
  if (kind === 'day') return addDays(anchor, delta);
  if (kind === 'week') return addDays(anchor, 7 * delta);
  if (kind === 'month') return shiftMonth(anchor, delta);
  return `${Number(anchor.slice(0, 4)) + delta}-01-01`;
}

/** All dates in a range, each with its stored row if any. Future days are flagged so charts do not show them as empty. */
export function daysInRange(totals: readonly DayTotal[], from: string, to: string, today: string) {
  const byDate = new Map(totals.map(row => [row.localDate, row]));
  const out: { localDate: string; steps: number; goal: number | null; recorded: boolean; future: boolean }[] = [];
  for (let key = from; key <= to; key = addDays(key, 1)) {
    const row = byDate.get(key);
    out.push({ localDate: key, steps: row?.steps ?? 0, goal: row?.goal ?? null, recorded: Boolean(row), future: key > today });
  }
  return out;
}

/** Calendar grid for a month: leading blanks (Monday first), then every day. */
export function monthGrid(totals: readonly DayTotal[], anchor: string, today: string) {
  const { from, to } = periodRange('month', anchor);
  const cells = daysInRange(totals, from, to, today);
  const leading = (new Date(`${from}T12:00:00`).getDay() + 6) % 7;
  return { leading, cells };
}

/** Monthly totals for a year. Months with no stored days are `null`, never zero. */
export function yearMonths(totals: readonly DayTotal[], year: number) {
  return Array.from({ length: 12 }, (_, index) => {
    const prefix = `${year}-${String(index + 1).padStart(2, '0')}`;
    const rows = totals.filter(row => row.localDate.startsWith(prefix));
    const days = daysInMonth(year, index + 1);
    if (!rows.length) return { month: index + 1, total: null as number | null, average: null as number | null, coveredDays: 0, days };
    const total = rows.reduce((sum, row) => sum + row.steps, 0);
    return { month: index + 1, total, average: Math.round(total / rows.length), coveredDays: rows.length, days };
  });
}

/** Percentage change versus a previous comparable period; null when there is nothing to compare against. */
export function changeVersus(current: number, previous: number | null) {
  if (previous === null || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Records, each stating the coverage it is computed from so it is never mislabelled as lifetime. */
export function personalRecords(totals: readonly DayTotal[], goal: number) {
  if (!totals.length) return { coverage: null, bestDay: null, bestWeek: null, bestMonth: null, longestStreak: 0, totalSteps: 0, goalDays: 0 };
  const sorted = [...totals].sort((a, b) => a.localDate.localeCompare(b.localDate));
  const byWeek = new Map<string, number>();
  const byMonth = new Map<string, number>();
  for (const row of sorted) {
    byWeek.set(weekStart(row.localDate), (byWeek.get(weekStart(row.localDate)) ?? 0) + row.steps);
    byMonth.set(row.localDate.slice(0, 7), (byMonth.get(row.localDate.slice(0, 7)) ?? 0) + row.steps);
  }
  const top = <T,>(entries: [string, number][], fn: (key: string, value: number) => T) => {
    const best = entries.reduce<[string, number] | null>((acc, entry) => (!acc || entry[1] > acc[1] ? entry : acc), null);
    return best && best[1] > 0 ? fn(best[0], best[1]) : null;
  };
  const bestDay = sorted.reduce((acc, row) => (row.steps > acc.steps ? row : acc), sorted[0]);
  const lastKnown = sorted[sorted.length - 1].localDate;
  return {
    // stored = days Walk holds a row for; recorded = days with at least one step. Health Connect cannot tell "no data" from "zero steps",
    // so stored days before the first recorded step are reported separately instead of being presented as history.
    coverage: (() => {
      const recorded = sorted.filter(row => row.steps > 0);
      const recordedFrom = recorded.length ? recorded[0].localDate : null;
      return { from: sorted[0].localDate, to: lastKnown, days: sorted.length, recordedFrom, recordedDays: recorded.length, emptyBeforeRecorded: recordedFrom ? sorted.filter(row => row.localDate < recordedFrom).length : sorted.length };
    })(),
    bestDay: bestDay.steps > 0 ? { localDate: bestDay.localDate, steps: bestDay.steps } : null,
    // A week or month is only a fair record when every day of it is stored; partial periods are skipped.
    bestWeek: top([...byWeek].filter(([start]) => addDays(start, 6) <= lastKnown && start >= sorted[0].localDate), (start, steps) => ({ start, steps })),
    bestMonth: top([...byMonth].filter(([month]) => monthEnd(`${month}-01`) <= lastKnown && `${month}-01` >= sorted[0].localDate), (month, steps) => ({ month, steps })),
    longestStreak: longestStreak(sorted, goal),
    totalSteps: sorted.reduce((sum, row) => sum + row.steps, 0),
    goalDays: sorted.filter(row => metGoal(row, goal)).length,
  };
}

// ---------- achievements ----------

export type Achievement = { id: string; title: string; body: string; group: 'steps' | 'habit' | 'social'; earned: boolean; progress: number; hint: string };

export type AchievementContext = {
  totals: readonly DayTotal[]; goal: number; today: string;
  communitiesJoined?: number; challengesCompleted?: number; communityChallengesCompleted?: number;
  sponsoredChallengesCompleted?: number; rewardsReceived?: number;
};

export function achievements(context: AchievementContext): Achievement[] {
  const { totals, goal, today } = context;
  const lifetime = totals.reduce((sum, day) => sum + day.steps, 0);
  const bestDay = totals.reduce((max, day) => Math.max(max, day.steps), 0);
  const goalDays = totals.filter(day => metGoal(day, goal)).length;
  const streak = Math.max(longestStreak(totals, goal), currentStreak(totals, goal, today));
  const activeDays = totals.filter(day => day.steps > 0).length;
  const item = (id: string, group: Achievement['group'], title: string, body: string, value: number, target: number, unit: string): Achievement => ({
    id, group, title, body, earned: value >= target, progress: Math.min(value / target, 1),
    hint: value >= target ? 'Earned' : `${Math.max(target - value, 0).toLocaleString()} ${unit} to go`,
  });
  return [
    item('first-walk', 'steps', 'First walk', 'Record your first steps in Walk', activeDays, 1, 'day'),
    item('day-5k', 'steps', '5,000 steps in a day', 'Reach 5,000 steps in one day', bestDay, 5000, 'steps'),
    item('day-10k', 'steps', '10,000 steps in a day', 'Reach 10,000 steps in one day', bestDay, 10000, 'steps'),
    item('day-20k', 'steps', '20,000 steps in a day', 'Reach 20,000 steps in one day', bestDay, 20000, 'steps'),
    item('lifetime-100k', 'steps', '100K steps', 'Walk 100,000 steps recorded in Walk', lifetime, 100000, 'steps'),
    item('lifetime-500k', 'steps', '500K steps', 'Walk 500,000 steps recorded in Walk', lifetime, 500000, 'steps'),
    item('first-goal', 'habit', 'Goal reached', 'Reach your daily goal once', goalDays, 1, 'day'),
    item('streak-3', 'habit', 'Three in a row', 'Meet your goal three days running', streak, 3, 'days'),
    item('streak-7', 'habit', 'A full week', 'Meet your goal seven days running', streak, 7, 'days'),
    item('streak-30', 'habit', 'Thirty-day streak', 'Meet your goal thirty days running', streak, 30, 'days'),
    item('first-community', 'social', 'Joined a community', 'Join your first community', context.communitiesJoined ?? 0, 1, 'community'),
    item('first-challenge', 'social', 'Challenge complete', 'Complete a challenge', context.challengesCompleted ?? 0, 1, 'challenge'),
    item('first-community-challenge', 'social', 'Team effort', 'Complete a community challenge', context.communityChallengesCompleted ?? 0, 1, 'challenge'),
    item('first-sponsored', 'social', 'Sponsored finisher', 'Complete a sponsored challenge', context.sponsoredChallengesCompleted ?? 0, 1, 'challenge'),
    item('first-reward', 'social', 'First reward', 'Receive a reward from a sponsored challenge', context.rewardsReceived ?? 0, 1, 'reward'),
  ];
}

/**
 * The real day each step or habit achievement was reached, taken from stored history (never from when the app first noticed it).
 * Returns only ids whose day can be determined from the days Walk holds; others stay undated rather than guessed.
 */
export function achievementDates(totals: readonly DayTotal[], goal: number): Record<string, string> {
  const days = [...totals].sort((a, b) => a.localDate.localeCompare(b.localDate));
  const out: Record<string, string> = {};
  const first = days.find(day => day.steps > 0); if (first) out['first-walk'] = first.localDate;
  for (const [id, target] of [['day-5k', 5000], ['day-10k', 10000], ['day-20k', 20000]] as const) {
    const hit = days.find(day => day.steps >= target); if (hit) out[id] = hit.localDate;
  }
  let sum = 0;
  for (const day of days) {
    sum += day.steps;
    if (sum >= 100000 && !out['lifetime-100k']) out['lifetime-100k'] = day.localDate;
    if (sum >= 500000 && !out['lifetime-500k']) out['lifetime-500k'] = day.localDate;
  }
  const goalDay = days.find(day => metGoal(day, goal)); if (goalDay) out['first-goal'] = goalDay.localDate;
  let run = 0; let prev: string | null = null;
  for (const day of days) {
    if (!metGoal(day, goal)) { run = 0; prev = null; continue; }
    run = prev && addDays(prev, 1) === day.localDate ? run + 1 : 1; prev = day.localDate;
    for (const [id, n] of [['streak-3', 3], ['streak-7', 7], ['streak-30', 30]] as const) if (run >= n && !out[id]) out[id] = day.localDate;
  }
  return out;
}

// ---------- free challenges ----------

export type FreeChallengeKind = 'period-total' | 'best-day' | 'goal-streak';
export type FreeChallengeTemplate = {
  id: string; title: string; description: string; kind: FreeChallengeKind; target: number; durationDays: number; unit: string; tag: string;
};

/** Free, on-device challenges. Progress comes only from the user's own history after they join. */
export const FREE_CHALLENGES: readonly FreeChallengeTemplate[] = [
  { id: 'local-10k-day', title: 'One big day', description: 'Walk 10,000 steps in a single day. You have a week.', kind: 'best-day', target: 10000, durationDays: 7, unit: 'steps in a day', tag: 'Daily target' },
  { id: 'local-streak-5', title: 'Five-day streak', description: 'Meet your daily goal five days in a row within two weeks.', kind: 'goal-streak', target: 5, durationDays: 14, unit: 'days in a row', tag: 'Consistency' },
  { id: 'local-56000-seven-days', title: '56K in seven days', description: 'Reach 56,000 steps across seven days.', kind: 'period-total', target: 56000, durationDays: 7, unit: 'steps', tag: 'Weekly total' },
  { id: 'local-250k-month', title: '250K in a month', description: 'Reach 250,000 steps across thirty days.', kind: 'period-total', target: 250000, durationDays: 30, unit: 'steps', tag: 'Monthly total' },
];

export type FreeChallengeStatus = {
  value: number; target: number; fraction: number; done: boolean; endsOn: string; joinedOn: string; daysLeft: number; expired: boolean;
  /** 'completed' once the target is met (kept for good), 'expired' if the window closed first, otherwise 'active'. */
  state: 'active' | 'completed' | 'expired'; completedOn: string | null; remaining: number; unit: 'steps' | 'days'; unitLabel: string;
};

/**
 * One source of truth for a joined free challenge, used by the list, the detail page and the filter counts.
 * Rules: the window is the join day plus durationDays-1 more calendar days; the whole join day counts; nothing before it does.
 * period-total sums steps in the window; best-day is the highest single day; goal-streak is the longest run of days that met
 * each day's own recorded goal (not today's goal), inside the window. completedOn is the first day the target was reached.
 */
export function freeChallengeProgress(template: FreeChallengeTemplate, joinedOn: string, totals: readonly DayTotal[], goal: number, today: string): FreeChallengeStatus {
  const endsOn = addDays(joinedOn, template.durationDays - 1);
  const window = totals.filter(row => row.localDate >= joinedOn && row.localDate <= endsOn).sort((x, y) => x.localDate.localeCompare(y.localDate));
  let value = 0;
  if (template.kind === 'period-total') value = window.reduce((sum, row) => sum + row.steps, 0);
  else if (template.kind === 'best-day') value = window.reduce((max, row) => Math.max(max, row.steps), 0);
  else value = longestStreak(window, goal);
  const done = value >= template.target;
  let completedOn: string | null = null;
  if (done) {
    for (let i = 0; i < window.length && !completedOn; i += 1) {
      const upto = window.slice(0, i + 1);
      const reached = template.kind === 'period-total' ? upto.reduce((sum, row) => sum + row.steps, 0) : template.kind === 'best-day' ? upto.reduce((max, row) => Math.max(max, row.steps), 0) : longestStreak(upto, goal);
      if (reached >= template.target) completedOn = window[i].localDate;
    }
  }
  const expired = !done && today > endsOn;
  const unit = template.kind === 'goal-streak' ? 'days' : 'steps';
  return { value, target: template.target, fraction: Math.min(value / template.target, 1), done, endsOn, joinedOn, daysLeft: Math.max(0, daysBetween(today, endsOn)), expired,
    state: done ? 'completed' : expired ? 'expired' : 'active', completedOn, remaining: Math.max(0, template.target - value), unit, unitLabel: template.kind === 'goal-streak' ? 'days in a row at your goal' : template.kind === 'best-day' ? 'steps in your best day' : 'steps' };
}

// ---------- short-duration TEST challenges (development only) ----------

export type TestChallengeTemplate = { id: string; title: string; description: string; target: number; minutes: number };

/** Solo, on-device test challenges. They never feed achievements, records, streaks or rewards. */
export const TEST_CHALLENGES: readonly TestChallengeTemplate[] = [
  { id: 'test-quick-start', title: 'Quick Start', description: '100 steps within 30 minutes', target: 100, minutes: 30 },
  { id: 'test-mini-walk', title: 'Mini Walk', description: '500 steps within 2 hours', target: 500, minutes: 120 },
  { id: 'test-power-walk', title: 'Power Walk', description: '1,000 steps within 4 hours', target: 1000, minutes: 240 },
];

export type TestAttemptState = 'active' | 'completed' | 'expired';

/** `steps` must be only steps recorded between the start instant and min(now, end). */
export function testAttemptStatus(template: TestChallengeTemplate, startedAtMs: number, steps: number, nowMs: number) {
  const endsAtMs = startedAtMs + template.minutes * 60_000;
  const done = steps >= template.target;
  const state: TestAttemptState = done ? 'completed' : nowMs >= endsAtMs ? 'expired' : 'active';
  return { state, endsAtMs, fraction: Math.min(steps / template.target, 1), remainingMs: Math.max(0, endsAtMs - nowMs) };
}

// ---------- which account may receive this phone's shared step history ----------

export type SharingAccess = 'bind' | 'ok' | 'blocked';

/**
 * This phone's Health Connect history belongs to ONE Walk account for social sharing: the first account
 * that explicitly turns sharing on. Another account signed in on the same phone is blocked until the owner
 * of the phone deliberately re-links it, so one person's steps are never uploaded to several accounts by accident.
 */
export function sharingAccess(boundUserId: string | null, currentUserId: string): SharingAccess {
  if (!boundUserId) return 'bind';
  return boundUserId === currentUserId ? 'ok' : 'blocked';
}
