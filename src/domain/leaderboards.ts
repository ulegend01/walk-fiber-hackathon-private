import type { LeaderboardEntry, UserProfile, VerifiedDailyActivity } from './models';

export function buildLeaderboard(
  profiles: readonly UserProfile[],
  activity: readonly VerifiedDailyActivity[],
  goal: number
): LeaderboardEntry[] {
  const activityByUser = new Map<string, VerifiedDailyActivity[]>();

  for (const day of activity) {
    const existing = activityByUser.get(day.userId) ?? [];
    existing.push(day);
    activityByUser.set(day.userId, existing);
  }

  return profiles
    .map(profile => {
      const days = activityByUser.get(profile.id) ?? [];
      return {
        rank: 0,
        userId: profile.id,
        displayName: profile.displayName,
        handle: profile.handle,
        steps: days.reduce((total, day) => total + day.steps, 0),
        goalDays: days.filter(day => day.steps >= goal).length,
      };
    })
    .sort(
      (left, right) =>
        right.steps - left.steps ||
        right.goalDays - left.goalDays ||
        left.handle.localeCompare(right.handle)
    )
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}
