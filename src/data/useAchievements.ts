import { useEffect, useMemo, useState } from 'react';

import { apiRequest, getSharedUser } from '../api/client';
import { achievementDates, achievements as buildAchievements, dateKey, FREE_CHALLENGES, freeChallengeProgress, type Achievement } from '../domain';
import { getAchievementUnlocks, listLocalChallenges, recordAchievementUnlocks } from './database';
import type { ActivityState } from './useActivity';

export type AchievementView = Achievement & { unlockedOn: string | null };

/**
 * Evaluates achievements from stored history and (when signed in) the account's real communities, challenges and
 * claims. First-seen unlock dates are persisted, so an achievement stays earned even if data is later unavailable.
 */
export function useAchievements(activity: ActivityState) {
  const [items, setItems] = useState<AchievementView[]>([]);
  const [counts, setCounts] = useState({ communities: 0, challenges: 0, rewards: 0 });

  useEffect(() => {
    if (!activity.profile) return;
    let live = true;
    void (async () => {
      const goal = activity.goal;
      let communities = 0; let challenges = 0; let rewards = 0;
      try {
        for (const challenge of await listLocalChallenges()) {
          const template = FREE_CHALLENGES.find(item => item.id === challenge.id);
          if (!template || !challenge.joinedAt) continue;
          if (freeChallengeProgress(template, dateKey(new Date(challenge.joinedAt)), activity.totals, goal, activity.today).done) challenges += 1;
        }
      } catch { /* the step-based achievements below do not depend on local challenges */ }
      try {
        if (await getSharedUser()) {
          const [joined, claims] = await Promise.all([
            apiRequest<{ communities: unknown[] }>('/v1/communities'),
            apiRequest<{ claims: { status: string }[] }>('/v1/claims'),
          ]);
          communities = joined.communities.length;
          rewards = claims.claims.filter(claim => claim.status === 'paid').length;
        }
      } catch { /* offline or signed out: persisted unlocks below still apply */ }
      const evaluated = buildAchievements({
        totals: activity.totals, goal, today: activity.today, communitiesJoined: communities,
        challengesCompleted: challenges + rewards, sponsoredChallengesCompleted: rewards, rewardsReceived: rewards,
      });
      let unlocks: Record<string, string> = {};
      try {
        // Only device-owned fitness achievements are remembered per phone. Community, challenge and reward achievements belong to the signed-in
        // account and are recomputed from it each time, so switching accounts can never hand one account another's social or financial unlocks.
        await recordAchievementUnlocks(activity.profile!.id, evaluated.filter(item => item.earned && item.group !== 'social').map(item => item.id), activity.today);
        unlocks = await getAchievementUnlocks(activity.profile!.id);
      } catch { /* never hide the achievement list because saving unlock dates failed */ }
      if (!live) return;
      setCounts({ communities, challenges: challenges + rewards, rewards });
      // Something once unlocked stays unlocked, even when today's data cannot be reached.
      // Dates come from the stored days themselves. If the day cannot be determined (history trimmed, or an account-derived achievement) no date is shown.
      const real = achievementDates(activity.totals, goal);
      setItems(evaluated.map(item => item.group === 'social' ? { ...item, unlockedOn: null } : { ...item, earned: item.earned || Boolean(unlocks[item.id]), unlockedOn: real[item.id] ?? null }));
    })();
    return () => { live = false; };
  }, [activity.profile, activity.totals, activity.goal, activity.today]);

  // Until the fuller evaluation (communities, challenges, saved unlock dates) is ready, show the step-based list immediately.
  const fallback = useMemo<AchievementView[]>(() => buildAchievements({ totals: activity.totals, goal: activity.goal, today: activity.today }).map(item => ({ ...item, unlockedOn: null })), [activity.totals, activity.goal, activity.today]);
  return { items: items.length ? items : fallback, counts };
}
