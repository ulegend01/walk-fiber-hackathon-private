/**
 * Pure activity insights built only from the user's own daily step totals.
 * Nothing here invents data: days with no stored total count as zero steps, and distance/energy
 * are labelled estimates derived from steps (real distance needs extra Health Connect permissions).
 */
export type DayTotal = { localDate: string; steps: number };

export function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function addDays(key: string, delta: number) {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() + delta);
  return dateKey(date);
}

/** The last `count` days ending at `today`, oldest first, zero-filled where nothing is stored. */
export function lastDays(totals: readonly DayTotal[], today: string, count: number): DayTotal[] {
  const byDate = new Map(totals.map(row => [row.localDate, row.steps]));
  return Array.from({ length: count }, (_, index) => {
    const localDate = addDays(today, index - (count - 1));
    return { localDate, steps: byDate.get(localDate) ?? 0 };
  });
}

export function currentStreak(totals: readonly DayTotal[], goal: number, today: string) {
  const byDate = new Map(totals.map(row => [row.localDate, row.steps]));
  // Today still counts if the goal is met; if not, it simply has not broken the streak yet.
  let cursor = (byDate.get(today) ?? 0) >= goal ? today : addDays(today, -1);
  let streak = 0;
  while ((byDate.get(cursor) ?? 0) >= goal && goal > 0) { streak += 1; cursor = addDays(cursor, -1); }
  return streak;
}

export function longestStreak(totals: readonly DayTotal[], goal: number) {
  const met = new Set(totals.filter(row => row.steps >= goal).map(row => row.localDate));
  let best = 0;
  for (const date of met) {
    if (met.has(addDays(date, -1))) continue; // only start counting at the beginning of a run
    let length = 0; let cursor = date;
    while (met.has(cursor)) { length += 1; cursor = addDays(cursor, 1); }
    best = Math.max(best, length);
  }
  return goal > 0 ? best : 0;
}

export function summarize(days: readonly DayTotal[], goal: number) {
  const total = days.reduce((sum, day) => sum + day.steps, 0);
  const best = days.reduce<DayTotal | null>((top, day) => (!top || day.steps > top.steps ? day : top), null);
  return {
    total,
    average: days.length ? Math.round(total / days.length) : 0,
    best: best && best.steps > 0 ? best : null,
    goalDays: days.filter(day => day.steps >= goal).length,
    activeDays: days.filter(day => day.steps > 0).length,
  };
}

/** Rough estimates only: 0.75 m per step and about 40 kcal per 1,000 steps. Always show them as estimates. */
export function estimateDistanceKm(steps: number) { return Math.round(steps * 0.75) / 1000; }
export function estimateKcal(steps: number) { return Math.round(steps * 0.04); }

export type Achievement = { id: string; title: string; body: string; earned: boolean; progress: number; hint: string };

export function achievements(totals: readonly DayTotal[], goal: number, today: string): Achievement[] {
  const lifetime = totals.reduce((sum, day) => sum + day.steps, 0);
  const bestDay = totals.reduce((max, day) => Math.max(max, day.steps), 0);
  const goalDays = totals.filter(day => day.steps >= goal).length;
  const longest = longestStreak(totals, goal);
  const now = currentStreak(totals, goal, today);
  const week = lastDays(totals, today, 7).reduce((sum, day) => sum + day.steps, 0);
  const item = (id: string, title: string, body: string, value: number, target: number, unit: string): Achievement => ({
    id, title, body, earned: value >= target, progress: Math.min(value / target, 1),
    hint: value >= target ? 'Earned' : `${Math.max(target - value, 0).toLocaleString()} ${unit} to go`,
  });
  return [
    item('first-goal', 'First goal', 'Reach your daily goal once', goalDays, 1, goalDays === 1 ? 'day' : 'days'),
    item('streak-3', 'Three in a row', 'Meet your goal three days running', Math.max(longest, now), 3, 'days'),
    item('streak-7', 'A week in motion', 'Meet your goal seven days running', Math.max(longest, now), 7, 'days'),
    item('big-day', 'Ten-thousand day', 'Walk 10,000 steps in one day', bestDay, 10000, 'steps'),
    item('week-70k', 'Strong week', 'Walk 70,000 steps in seven days', week, 70000, 'steps'),
    item('lifetime-100k', '100K club', 'Walk 100,000 recorded steps', lifetime, 100000, 'steps'),
    item('lifetime-500k', '500K club', 'Walk 500,000 recorded steps', lifetime, 500000, 'steps'),
  ];
}

export type FreeChallengeKind = 'period-total' | 'best-day' | 'goal-streak';
export type FreeChallengeTemplate = {
  id: string; title: string; description: string; kind: FreeChallengeKind; target: number; durationDays: number;
};

/** Free, on-device challenges. Progress comes only from the user's own history after they join. */
export const FREE_CHALLENGES: readonly FreeChallengeTemplate[] = [
  { id: 'local-10k-day', title: 'One big day', description: 'Walk 10,000 steps in a single day within a week.', kind: 'best-day', target: 10000, durationDays: 7 },
  { id: 'local-streak-5', title: 'Five-day streak', description: 'Meet your daily goal five days in a row within two weeks.', kind: 'goal-streak', target: 5, durationDays: 14 },
  { id: 'local-56000-seven-days', title: '56K in seven days', description: 'Reach 56,000 steps across seven days.', kind: 'period-total', target: 56000, durationDays: 7 },
  { id: 'local-250k-month', title: '250K in a month', description: 'Reach 250,000 steps across thirty days.', kind: 'period-total', target: 250000, durationDays: 30 },
];

export function freeChallengeProgress(template: FreeChallengeTemplate, joinedOn: string, totals: readonly DayTotal[], goal: number, today: string) {
  const endsOn = addDays(joinedOn, template.durationDays - 1);
  const window = totals.filter(row => row.localDate >= joinedOn && row.localDate <= endsOn);
  let value = 0;
  if (template.kind === 'period-total') value = window.reduce((sum, row) => sum + row.steps, 0);
  else if (template.kind === 'best-day') value = window.reduce((max, row) => Math.max(max, row.steps), 0);
  else value = longestStreak(window, goal);
  const done = value >= template.target;
  const daysLeft = Math.max(0, Math.round((new Date(`${endsOn}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86400000));
  return { value, target: template.target, fraction: Math.min(value / template.target, 1), done, endsOn, daysLeft, expired: !done && today > endsOn };
}
