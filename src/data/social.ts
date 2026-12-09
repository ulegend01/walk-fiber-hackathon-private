import { apiRequest } from '../api/client';
import { addDays, dateKey } from '../domain';
import type { DayTotal } from '../domain';
import { getInstallId } from './install';

export type SharingState = { enabled: boolean; device: 'unlinked' | 'linked-to-you' | 'linked-elsewhere'; firstDate?: string; linkedHandle?: string };

/** Which account this phone's step history feeds is decided by the server, per app install. */
export async function getSharing(): Promise<SharingState> {
  const deviceId = await getInstallId();
  return apiRequest<SharingState>(`/v1/social/sharing?deviceId=${encodeURIComponent(deviceId)}`);
}

/** Pushes the last 30 days of this phone's totals. The server ignores days before this account's link date and refuses unlinked accounts. */
export async function pushSharedSteps(totals: readonly DayTotal[], today: string) {
  const from = addDays(today, -29);
  const days = totals.filter(row => row.localDate >= from && row.localDate <= today && row.steps <= 100_000).map(row => ({ localDate: row.localDate, steps: row.steps }));
  if (!days.length) return false;
  await apiRequest('/v1/social/steps', { method: 'PUT', body: JSON.stringify({ deviceId: await getInstallId(), days }) });
  return true;
}

export async function setSharing(enabled: boolean, totals: readonly DayTotal[], today: string): Promise<SharingState> {
  await apiRequest('/v1/social/sharing', { method: 'PUT', body: JSON.stringify({ enabled, deviceId: await getInstallId() }) });
  if (enabled) await pushSharedSteps(totals, today);
  return getSharing();
}

/** Deliberate re-link after the phone owner confirms. Takes effect from tomorrow; earlier days stay with the previous account. */
export async function relinkToCurrentAccount() {
  return apiRequest<{ linked: boolean; firstDate: string }>('/v1/social/relink', { method: 'POST', body: JSON.stringify({ deviceId: await getInstallId(), confirm: true, localDate: dateKey(new Date()) }) });
}
