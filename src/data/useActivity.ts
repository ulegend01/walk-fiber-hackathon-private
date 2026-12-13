import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { openHealthConnectSettings } from 'react-native-health-connect';

import { getProfile, getVerifiedActivity } from './database';
import { getApiToken } from '../api/client';
import { errorCode, track } from './analytics';
import { getOrCreateLocalSubjectId } from './session';
import { getSharing, pushSharedSteps } from './social';
import { createSyncGate, dateKey, type DayTotal, type UserProfile } from '../domain';
import { requestStepAccess, stepAccess, syncRecentHistory, type StepAccess } from '../health/activity';
let reportedConnected = false; let reportedSync = false;

export type ActivityState = {
  profile: UserProfile | null;
  totals: DayTotal[];
  today: string;
  goal: number;
  access: StepAccess | 'unknown';
  syncing: boolean;
  /** An Android permission request is in flight. */
  requesting: boolean;
  lastSync: number | null;
  error: string;
  /** The last explicit permission request was refused or never showed a dialog; Android may stop asking after repeated refusals. */
  requestDenied: boolean;
  /** Why the last request did not complete (shown to the person), empty when there was nothing to report. */
  permissionError: string;
  /** refresh(true) asks Android for step access; refresh(false) re-reads Health Connect. */
  refresh: (requestAccess?: boolean) => Promise<void>;
  openSettings: () => void;
};

/**
 * ONE shared activity and permission state for the whole app. Home, Activity, Social, Profile, Challenges and Settings all read the same
 * store, so a permission change or a finished sync is seen identically everywhere (no per-screen copies that can disagree).
 */
type Core = Omit<ActivityState, 'refresh' | 'openSettings' | 'goal'>;
let state: Core = { profile: null, totals: [], today: dateKey(new Date()), access: 'unknown', syncing: false, requesting: false, lastSync: null, error: '', requestDenied: false, permissionError: '' };
const listeners = new Set<() => void>();
function set(patch: Partial<Core>) { state = { ...state, ...patch }; for (const listener of listeners) listener(); }

async function load() {
  const subject = await getOrCreateLocalSubjectId();
  const local = await getProfile(subject);
  const now = dateKey(new Date());
  if (!local) { set({ profile: null, today: now }); return null; }
  const rows = await getVerifiedActivity(local.id, '2000-01-01', now);
  set({ profile: local, today: now, totals: rows.map(row => ({ localDate: row.local_date, steps: row.steps, goal: row.goal_steps })) });
  return local;
}

/** Re-reads the saved profile so a changed goal shows on every screen immediately. */
export async function reloadProfile() { await load().catch(() => null); }

/** One sync at a time; it never asks for permission (that is a separate, explicit user action). */
async function syncOnce() {
  set({ syncing: true, error: '' });
  try {
    const local = await load();
    if (!local) return;
    const result = await syncRecentHistory(local.id, local.dailyStepGoal, false);
    set({ access: result.access, ...(result.access === 'granted' ? { requestDenied: false, permissionError: '' } : {}) });
    if (result.access === 'granted' && !reportedConnected) { reportedConnected = true; track('health_connect_connected'); }
    if (result.error) { set({ error: 'Could not refresh from Health Connect. Showing what is saved on this phone.' }); track('sync_failed', { kind: 'health_connect_read', reason: errorCode(result.error) }); }
    else if (result.access === 'granted') { set({ lastSync: Date.now() }); if (!reportedSync) { reportedSync = true; track('first_sync'); } }
    const fresh = await load();
    // Only a granted permission lets steps be shared: with access off, saved steps are never re-uploaded as new activity.
    if (fresh && result.access === 'granted' && (await getApiToken())) {
      try { if ((await getSharing()).enabled) { const rows = await getVerifiedActivity(fresh.id, '2000-01-01', dateKey(new Date())); await pushSharedSteps(rows.map(row => ({ localDate: row.local_date, steps: row.steps })), dateKey(new Date())); } } catch (caught) { track('sync_failed', { kind: 'shared_steps', reason: errorCode(caught) }); }
    }
  } catch (caught) {
    set({ error: 'Could not refresh. Showing what is saved on this phone.' }); track('sync_failed', { kind: 'sync', reason: errorCode(caught) });
  } finally { set({ syncing: false }); }
}
const gate = createSyncGate(async () => { await syncOnce(); });

/** Re-reads the real granted-permission result from Health Connect. Never trusted from memory. */
export async function recheckAccess() {
  const current = await stepAccess(false);
  set({ access: current, ...(current === 'granted' ? { requestDenied: false, permissionError: '' } : {}) });
  return current;
}

export function openHealthSettings() {
  try { openHealthConnectSettings(); } catch { set({ permissionError: 'Walk could not open Health Connect. Open the Health Connect app, choose App permissions, then Walk.' }); }
}

/** The explicit "Allow step access" action. It always ends in a visible outcome: granted, a dialog result, or a recovery path. */
export async function requestAccess() {
  if (state.requesting) return;
  set({ requesting: true, permissionError: '' });
  try {
    const result = await requestStepAccess();
    set({ access: result.access });
    track('health_connect_permission', { status: result.access === 'granted' ? 'granted' : result.access === 'unavailable' ? 'unavailable' : result.dialog === 'shown' ? 'denied' : 'not_shown' });
    if (result.access === 'granted') { set({ requestDenied: false, permissionError: '' }); await gate.request(false, false); return; }
    set({ requestDenied: true });
    if (result.access === 'unavailable') { set({ permissionError: 'Health Connect is not available on this phone.' }); return; }
    if (result.dialog === 'error') set({ permissionError: `Android could not show the permission request${result.error ? ` (${result.error})` : ''}. Opening Health Connect settings instead.` });
    else if (result.dialog === 'not-shown') set({ permissionError: 'Android did not show the permission request (it stops asking after a few refusals). Opening Health Connect settings so you can allow Steps for Walk.' });
    if (result.dialog !== 'shown') openHealthSettings();
  } finally { set({ requesting: false }); }
}

let subscribers = 0; let appStateSub: { remove: () => void } | null = null;
function subscribe(listener: () => void) {
  listeners.add(listener); subscribers += 1;
  if (subscribers === 1) {
    void load().catch(() => null);
    // Permission can change in Android settings while Walk is away: re-read it on every return to the foreground (not rate limited), then sync.
    appStateSub = AppState.addEventListener('change', next => { if (next === 'active') void recheckAccess().then(() => gate.request(false, true)); });
  }
  return () => { listeners.delete(listener); subscribers -= 1; if (subscribers === 0) { appStateSub?.remove(); appStateSub = null; } };
}
const snapshot = () => state;

export function useActivity(): ActivityState {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  useFocusEffect(useCallback(() => { void recheckAccess().then(() => gate.request(false, true)); }, []));
  useEffect(() => { void stepAccess(false).then(access => set({ access })); }, []);
  const refresh = useCallback(async (request = false) => {
    if (request) { await requestAccess(); return; }
    const outcome = await gate.request(false, false);
    if (outcome !== 'ran') await load().catch(() => null);
  }, []);
  return { ...current, goal: current.profile?.dailyStepGoal ?? 8000, refresh, openSettings: openHealthSettings };
}
