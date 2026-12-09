import { apiRequest } from '../api/client';
import { addDays } from '../domain';
import type { DayTotal } from '../domain';

export type SharingState = { enabled: boolean };

export async function getSharing(): Promise<SharingState> {
  const result = await apiRequest<{ enabled: boolean }>('/v1/social/sharing');
  return { enabled: result.enabled };
}

/** Pushes the last 30 days of this phone's totals. Only called while sharing is on; social-only, never reward evidence. */
export async function pushSharedSteps(totals: readonly DayTotal[], today: string) {
  const from = addDays(today, -29);
  const days = totals.filter(row => row.localDate >= from && row.localDate <= today && row.steps <= 100_000).map(row => ({ localDate: row.localDate, steps: row.steps }));
  if (days.length) await apiRequest('/v1/social/steps', { method: 'PUT', body: JSON.stringify({ days }) });
}

export async function setSharing(enabled: boolean, totals: readonly DayTotal[], today: string): Promise<SharingState> {
  const result = await apiRequest<{ enabled: boolean }>('/v1/social/sharing', { method: 'PUT', body: JSON.stringify({ enabled }) });
  if (result.enabled) await pushSharedSteps(totals, today);
  return { enabled: result.enabled };
}
