import { apiRequest, getApiToken } from '../api/client';
import { track } from './analytics';
import { getProfile, saveProfile } from './database';
import { emitDataChanged } from './refresh';
import { getOrCreateLocalSubjectId } from './session';
import { reloadProfile } from './useActivity';

/** Saves the goal on this phone (so every screen shows it at once) and on the account, when signed in. The account copy is best effort: a bad connection never blocks the person. */
export async function saveDailyGoal(goal: number, source: 'onboarding' | 'settings' = 'onboarding') {
  const subject = await getOrCreateLocalSubjectId(); const existing = await getProfile(subject);
  if (existing) await saveProfile(subject, { displayName: existing.displayName, handle: existing.handle, bio: existing.bio, avatarUri: existing.avatarUri, dailyStepGoal: goal });
  await reloadProfile(); emitDataChanged('activity', 'account');
  track(source === 'onboarding' ? 'goal_set' : 'goal_changed', { source });
  if (await getApiToken()) await apiRequest('/v1/me/goal', { method: 'PUT', body: JSON.stringify({ dailyStepGoal: goal }) }).catch(() => null);
}
