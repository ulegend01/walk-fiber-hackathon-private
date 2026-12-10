import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';
import { aggregateGroupByDuration, aggregateRecord, getChanges, getGrantedPermissions, initialize, requestPermission } from 'react-native-health-connect';

import { clearVerifiedDays, datesForRecords, getVerifiedActivity, rememberRecordDays, upsertVerifiedActivity } from '../data/database';
import { addDays, classifyDays, dateKey } from '../domain';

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

export type AccessRequest = { access: StepAccess; dialog: 'shown' | 'not-shown' | 'error'; error?: string };

/**
 * The explicit permission request. It reports whether Android actually showed its dialog: while the dialog is up Walk is paused (AppState leaves
 * 'active'). A request that finishes at once, or is still pending after 2 s with Walk never leaving the foreground, did not show a dialog
 * (Android stops showing it after repeated refusals), so the caller sends the person to Health Connect's own settings instead of doing nothing.
 */
export async function requestStepAccess(): Promise<AccessRequest> {
  try {
    if (!(await initialize())) return { access: 'unavailable', dialog: 'not-shown' };
    const allowed = async () => (await getGrantedPermissions()).some(item => item.recordType === 'Steps' && item.accessType === 'read');
    if (await allowed()) return { access: 'granted', dialog: 'not-shown' };
    let left = false;
    const subscription = AppState.addEventListener('change', next => { if (next !== 'active') left = true; });
    try {
      const pending = requestPermission([{ accessType: 'read', recordType: 'Steps' }]).then(() => 'done' as const);
      const first = await Promise.race([pending, new Promise<'wait'>(resolve => setTimeout(() => resolve('wait'), 2000))]);
      if (first === 'wait' && !left) return { access: (await allowed()) ? 'granted' : 'denied', dialog: 'not-shown' };
      if (first === 'wait') await pending;
    } finally { subscription.remove(); }
    return { access: (await allowed()) ? 'granted' : 'denied', dialog: left ? 'shown' : 'not-shown' };
  } catch (error) {
    return { access: 'denied', dialog: 'error', error: error instanceof Error ? error.message : undefined };
  }
}

/** Health Connect's own aggregation, which de-duplicates overlapping sources by the user's priority order. */
async function stepsForDay(key: string, now: Date) {
  const { start, end } = dayBounds(key, now);
  const result = await aggregateRecord({ recordType: 'Steps', timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() } });
  // The wrapper maps a null native aggregate to 0, so only a non-empty dataOrigins proves that records exist for the day.
  return { steps: Number(result.COUNT_TOTAL ?? 0), hasData: (result.dataOrigins?.length ?? 0) > 0 };
}

async function inChunks<T>(items: readonly string[], size: number, work: (item: string) => Promise<T>) {
  const out: T[] = [];
  for (let index = 0; index < items.length; index += size) out.push(...(await Promise.all(items.slice(index, index + size).map(work))));
  return out;
}

export type SyncResult = { access: StepAccess; daysRead: number; error?: string; changedOlderDays?: number };

const TOKEN_KEY = 'walk.hc.changes-token';

/**
 * Health Connect change tracking (token valid ~30 days). It complements the 30-day re-read: a record edited or
 * added for a day OLDER than the window is noticed here and that single day is re-aggregated. Rules:
 *  - no token yet: take one now (it only reports changes from this moment on);
 *  - token expired or any error: keep the stored history untouched, take a fresh token, rely on the 30-day re-read;
 *  - a deletion only names a record id: a local record-id-to-dates map (records seen through this log, including ones that span midnight) dates it; ids never seen cannot be located;
 *  - nothing is ever removed because of a failure or a revoked permission.
 */
async function olderDaysChanged(window: readonly string[]): Promise<string[]> {
  try {
    const stored = await SecureStore.getItemAsync(TOKEN_KEY);
    if (!stored) {
      const first = await getChanges({ recordTypes: ['Steps'] });
      await SecureStore.setItemAsync(TOKEN_KEY, first.nextChangesToken);
      return [];
    }
    const dirty = new Set<string>();
    let token = stored;
    for (let page = 0; page < 20; page += 1) {
      const result = await getChanges({ changesToken: token });
      if (result.changesTokenExpired) {
        const fresh = await getChanges({ recordTypes: ['Steps'] });
        await SecureStore.setItemAsync(TOKEN_KEY, fresh.nextChangesToken);
        return [];
      }
      const remembered: { recordId: string; days: string[] }[] = [];
      for (const change of result.upsertionChanges) {
        const record = change.record as { startTime?: string; endTime?: string; metadata?: { id?: string } };
        if (!record.startTime) continue;
        const first = dateKey(new Date(record.startTime));
        const last = record.endTime ? dateKey(new Date(record.endTime)) : first;
        const days = [first]; // a record may span midnight: every local date it touches is affected
        for (let day = first; day < last && days.length < 8; day = addDays(day, 1)) days.push(addDays(day, 1));
        const id = record.metadata?.id;
        if (id) { for (const old of await datesForRecords([id], false)) dirty.add(old); remembered.push({ recordId: id, days }); }
        for (const day of days) dirty.add(day);
      }
      await rememberRecordDays(remembered);
      // A deletion names only the record id: the local map says which dates to re-read. Unknown ids cannot be dated and are skipped.
      const deletedIds = result.deletionChanges.map(change => (change as { recordId?: string }).recordId).filter((id): id is string => Boolean(id));
      for (const day of await datesForRecords(deletedIds, true)) dirty.add(day);
      token = result.nextChangesToken;
      await SecureStore.setItemAsync(TOKEN_KEY, token);
      if (!result.hasMore) break;
    }
    return [...dirty].filter(key => !window.includes(key));
  } catch {
    return [];
  }
}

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
    const rows = await inChunks(wanted, 8, async key => ({ localDate: key, ...(await stepsForDay(key, now)) }));
    const stored = new Set((await getVerifiedActivity(profileId, window[window.length - 1], today)).map(row => row.local_date));
    const plan = classifyDays(rows, stored);
    await upsertVerifiedActivity(profileId, plan.store, { goalSteps: goal, goalFromDate: today });
    await clearVerifiedDays(profileId, plan.clear);
    // Corrections to days older than the window, found through Health Connect's change log (needs the history permission to read them).
    let changedOlderDays = 0;
    try {
      const older = await olderDaysChanged(window);
      if (older.length && (await getGrantedPermissions()).some(item => (item as { recordType: string }).recordType === 'ReadHealthDataHistory')) {
        const olderRows = await inChunks(older, 5, async key => ({ localDate: key, ...(await stepsForDay(key, now)) }));
        const olderPlan = classifyDays(olderRows, new Set((await getVerifiedActivity(profileId, older.reduce((a, b) => (a < b ? a : b)), older.reduce((a, b) => (a > b ? a : b)))).map(row => row.local_date)));
        await upsertVerifiedActivity(profileId, olderPlan.store, { goalSteps: goal });
        await clearVerifiedDays(profileId, olderPlan.clear);
        changedOlderDays = olderRows.length;
      }
    } catch { /* keep the history we already have */ }
    return { access, daysRead: rows.length, changedOlderDays };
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
    const rows = classifyDays(await inChunks(keys, 10, async key => ({ localDate: key, ...(await stepsForDay(key, now)) })), new Set()).store;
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
