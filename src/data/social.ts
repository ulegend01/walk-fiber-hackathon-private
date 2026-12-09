import * as SecureStore from 'expo-secure-store';

import { apiRequest, getSharedUser } from '../api/client';
import { addDays, sharingAccess } from '../domain';
import type { DayTotal } from '../domain';

const BOUND_KEY = 'walk.social.bound-user';

export type SharingState = { enabled: boolean; boundTo: string | null; blockedFor: { id: string; handle: string } | null };

export async function getBoundUser() { return SecureStore.getItemAsync(BOUND_KEY); }

export async function getSharing(): Promise<SharingState> {
  const [result, user, bound] = await Promise.all([apiRequest<{ enabled: boolean }>('/v1/social/sharing'), getSharedUser(), getBoundUser()]);
  const blocked = Boolean(user) && sharingAccess(bound, user!.id) === 'blocked';
  return { enabled: result.enabled, boundTo: bound, blockedFor: blocked && user ? { id: user.id, handle: user.handle } : null };
}

/** Pushes the last 30 days of this phone's totals, only to the account this phone's history is linked to. */
export async function pushSharedSteps(totals: readonly DayTotal[], today: string) {
  const user = await getSharedUser();
  if (!user || sharingAccess(await getBoundUser(), user.id) !== 'ok') return false;
  const from = addDays(today, -29);
  const days = totals.filter(row => row.localDate >= from && row.localDate <= today && row.steps <= 100_000).map(row => ({ localDate: row.localDate, steps: row.steps }));
  if (days.length) await apiRequest('/v1/social/steps', { method: 'PUT', body: JSON.stringify({ days }) });
  return true;
}

export async function setSharing(enabled: boolean, totals: readonly DayTotal[], today: string): Promise<SharingState> {
  const user = await getSharedUser();
  if (!user) throw new Error('Sign in to share steps with communities.');
  if (enabled) {
    const access = sharingAccess(await getBoundUser(), user.id);
    if (access === 'blocked') throw new Error('This phone’s step history is linked to another Walk account.');
    if (access === 'bind') await SecureStore.setItemAsync(BOUND_KEY, user.id);
  }
  await apiRequest('/v1/social/sharing', { method: 'PUT', body: JSON.stringify({ enabled }) });
  if (enabled) await pushSharedSteps(totals, today);
  return getSharing();
}

/** Deliberate re-link after the phone owner confirms. The previous account's already-shared days stay with that account until it turns sharing off. */
export async function relinkToCurrentAccount() {
  const user = await getSharedUser();
  if (!user) throw new Error('Sign in first.');
  await SecureStore.setItemAsync(BOUND_KEY, user.id);
}
