import type { DashboardSnapshot, VerifiedDailyActivity } from './models';

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildDashboardSnapshot(
  activity: readonly VerifiedDailyActivity[],
  dailyGoal: number,
  now: Date
): DashboardSnapshot {
  const byDate = new Map(activity.map(day => [day.localDate, day.steps]));
  const days = Array.from({ length: 7 }, (_, offset) => {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - offset);
    const key = dateKey(date);
    return { date: key, steps: byDate.get(key) ?? 0 };
  });
  const todaySteps = days[0].steps;
  const firstStreakIndex = todaySteps >= dailyGoal ? 0 : 1;
  let currentStreak = 0;

  for (let index = firstStreakIndex; index < days.length; index++) {
    if (days[index].steps < dailyGoal) break;
    currentStreak += 1;
  }

  return {
    todaySteps,
    dailyGoal,
    dailyProgress: Math.min(todaySteps / dailyGoal, 1),
    sevenDaySteps: days.reduce((total, day) => total + day.steps, 0),
    goalDays: days.filter(day => day.steps >= dailyGoal).length,
    currentStreak,
  };
}
