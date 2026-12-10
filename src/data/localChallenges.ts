import { dateKey, FREE_CHALLENGES, freeChallengeProgress, type FreeChallengeStatus, type FreeChallengeTemplate } from '../domain';
import { getOrCreateLocalSubjectId } from './session';
import { getProfile, getVerifiedActivity, listLocalChallenges, type LocalChallenge } from './database';

export type LocalChallengeView = { challenge: LocalChallenge; template: FreeChallengeTemplate | undefined; joined: boolean; status: FreeChallengeStatus | null };

/** Single loader for personal challenges: the list, the detail page and the filter counts all read this, so they cannot disagree. */
export async function loadLocalChallengeViews(): Promise<LocalChallengeView[]> {
  const challenges = await listLocalChallenges();
  const today = dateKey(new Date());
  let totals: { localDate: string; steps: number; goal: number | null }[] = [];
  let goal = 0;
  if (challenges.some(item => item.joinedAt)) {
    const profile = await getProfile(await getOrCreateLocalSubjectId());
    if (profile) { goal = profile.dailyStepGoal; totals = (await getVerifiedActivity(profile.id, '2000-01-01', today)).map(row => ({ localDate: row.local_date, steps: row.steps, goal: row.goal_steps })); }
  }
  return challenges.map(challenge => {
    const template = FREE_CHALLENGES.find(item => item.id === challenge.id);
    const joined = Boolean(challenge.joinedAt);
    const status = joined && template && challenge.joinedAt ? freeChallengeProgress(template, dateKey(new Date(challenge.joinedAt)), totals, goal, today) : null;
    return { challenge, template, joined, status };
  });
}
