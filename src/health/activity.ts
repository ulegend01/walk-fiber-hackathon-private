import { aggregateGroupByDuration, aggregateRecord, getGrantedPermissions, initialize, requestPermission } from 'react-native-health-connect';

import { upsertVerifiedActivity } from '../data/database';
import { addDays, dateKey } from '../domain';

export type StepAccess = 'granted' | 'denied' | 'unavailable';

/** Local calendar-day bounds built from the device's current time zone, so DST and travel days stay correct. */
function dayBounds(key: string, now: Date) {
  const [year, month, day] = key.split('-').map(Number);
  const start = new Date(year, month - 1, day, 0, 0, 0, 0);
  const nextMidnight = new Date(year, month - 1, day + 1, 0, 0, 0, 0);
  return { start, end: nextMidnight.getTime() > now.getTime() ? now : nextMidnight };
}

export async function stepAccess(requestAccess = false): Promise<StepAccess> {
  try {
    if (!(await initialize())) return 'unavailable';
    const allowed = async () => (await getGrantedPermissions()).some(item => item.recordType === 'Steps' && item.accessType === 'read');
    if (await allowed()) return 'granted';
    if (!requestAccess) return 'denied';
    await requestPermission([{ accessType: 'read', recordType: 'Steps' }]);
    return (await allowed()) ? 'granted' : 'denied';
  } catch {
    return 'unavailable';
  }
}

/** Health Connect's own aggregation, which de-duplicates overlapping sources by the user's priority order. */
async function stepsForDay(key: string, now: Date) {
  const { start, end } = dayBounds(key, now);
  const result = await aggregateRecord({ recordType: 'Steps', timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() } });
  return Number(result.COUNT_TOTAL ?? 0);
}

async function inChunks<T>(items: readonly string[], size: number, work: (item: string) => Promise<T>) {
  const out: T[] = [];
  for (let index = 0; index < items.length; index += size) out.push(...(await Promise.all(items.slice(index, index + size).map(work))));
  return out;
}

export type SyncResult = { access: StepAccess; daysRead: number; error?: string };

/**
 * Sync. Re-reads the last 30 days (the window Health Connect allows by default) so late, changed and deleted data is reflected.
 * Days inside this window are stored even when 0, because the phone was able to report them.
 */
export async function syncRecentHistory(profileId: string, goal: number, requestAccess = false): Promise<SyncResult> {
  const access = await stepAccess(requestAccess);
  if (access !== 'granted') return { access, daysRead: 0 };
  try {
    const now = new Date();
    const today = dateKey(now);
    const window = Array.from({ length: 30 }, (_, index) => addDays(today, -index));
    // The whole 30-day window is re-read every time, so records deleted in Health Connect also disappear here.
    // Older days cannot be re-checked without the extended-history permission and are kept as last read.
    const wanted = window;
    const rows = await inChunks(wanted, 8, async key => ({ localDate: key, steps: await stepsForDay(key, now) }));
    await upsertVerifiedActivity(profileId, rows, { goalSteps: goal, goalFromDate: today });
    return { access, daysRead: rows.length };
  } catch (error) {
    return { access, daysRead: 0, error: error instanceof Error ? error.message : 'Health Connect could not be read.' };
  }
}

export type HistoryResult = { status: 'loaded' | 'needs-permission' | 'unsupported' | 'error'; daysStored: number; message?: string };

/**
 * Optional: reads older history when the user grants Health Connect's extended-history permission.
 * Health Connect cannot tell "no data" from "zero steps" for a day before the user's data existed, so
 * days that report 0 are NOT stored; they remain "no data" in Walk.
 */
export async function loadEarlierHistory(profileId: string, goal: number, daysBack = 365): Promise<HistoryResult> {
  try {
    if (!(await initialize())) return { status: 'unsupported', daysStored: 0 };
    const hasHistory = async () => (await getGrantedPermissions()).some(item => (item as { recordType: string }).recordType === 'ReadHealthDataHistory');
    if (!(await hasHistory())) {
      await requestPermission([{ accessType: 'read', recordType: 'ReadHealthDataHistory' }]);
      if (!(await hasHistory())) return { status: 'needs-permission', daysStored: 0, message: 'Extended history was not allowed. Walk can only show the last 30 days from Health Connect.' };
    }
    const now = new Date();
    const keys = Array.from({ length: daysBack }, (_, index) => addDays(dateKey(now), -(index + 30)));
    const rows = (await inChunks(keys, 10, async key => ({ localDate: key, steps: await stepsForDay(key, now) }))).filter(row => row.steps > 0);
    await upsertVerifiedActivity(profileId, rows, { goalSteps: goal });
    return { status: 'loaded', daysStored: rows.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    return { status: /history|permission|not supported/i.test(message) ? 'unsupported' : 'error', daysStored: 0, message: 'Earlier history is not available from Health Connect on this phone.' };
  }
}

export type HourlySteps = { hour: number; steps: number }[];

/** Hourly distribution for one day, straight from Health Connect. Not stored; it is re-read when needed. */
export async function readHourlySteps(key: string): Promise<HourlySteps | null> {
  try {
    if (!(await initialize())) return null;
    const now = new Date();
    const { start, end } = dayBounds(key, now);
    const slices = await aggregateGroupByDuration({
      recordType: 'Steps',
      timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() },
      timeRangeSlicer: { duration: 'HOURS', length: 1 },
    });
    const hours: HourlySteps = Array.from({ length: 24 }, (_, hour) => ({ hour, steps: 0 }));
    for (const slice of slices) {
      const hour = new Date(slice.startTime).getHours();
      if (hours[hour]) hours[hour].steps += Number(slice.result.COUNT_TOTAL ?? 0);
    }
    return hours;
  } catch {
    return null;
  }
}

/** Steps recorded between two instants (e.g. a test challenge window). Health Connect de-duplicates sources. */
export async function stepsBetween(startMs: number, endMs: number): Promise<number | null> {
  try {
    if (!(await initialize())) return null;
    if (endMs <= startMs) return 0;
    const result = await aggregateRecord({ recordType: 'Steps', timeRangeFilter: { operator: 'between', startTime: new Date(startMs).toISOString(), endTime: new Date(endMs).toISOString() } });
    return Number(result.COUNT_TOTAL ?? 0);
  } catch { return null; }
}
