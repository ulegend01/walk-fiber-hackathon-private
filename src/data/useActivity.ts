import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { getProfile, getVerifiedActivity } from './database';
import { getApiToken } from '../api/client';
import { getOrCreateLocalSubjectId } from './session';
import { getSharing, pushSharedSteps } from './social';
import { createSyncGate, dateKey, type DayTotal, type UserProfile } from '../domain';
import { stepAccess, syncRecentHistory, type StepAccess } from '../health/activity';

export type ActivityState = {
  profile: UserProfile | null;
  totals: DayTotal[];
  today: string;
  goal: number;
  access: StepAccess | 'unknown';
  syncing: boolean;
  lastSync: number | null;
  error: string;
  /** The last explicit permission request was refused; Android may not show its dialog again. */
  requestDenied: boolean;
  refresh: (requestAccess?: boolean) => Promise<void>;
};

/** Loads the local profile and stored history, then syncs recent days from Health Connect (at most once a minute automatically). */
/** One sync at a time across every screen that uses this hook: concurrent syncs collide on the local database transaction. */
/** Every screen showing activity re-reads the stored history when any sync finishes, so Home, Activity and Profile never disagree. */
const reloaders = new Set<() => Promise<unknown>>();
/** Mounted screens that can run a sync; the shared single-flight gate runs it through the first one. */
const gateRunners = new Set<(requestAccess: boolean) => Promise<void>>();
const gate = createSyncGate(async requestAccess => { const [run] = gateRunners; if (run) await run(requestAccess); });

export function useActivity(): ActivityState {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [totals, setTotals] = useState<DayTotal[]>([]);
  const [access, setAccess] = useState<StepAccess | 'unknown'>('unknown');
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [requestDenied, setRequestDenied] = useState(false);
  const [today, setToday] = useState(dateKey(new Date()));

  const load = useCallback(async () => {
    const subject = await getOrCreateLocalSubjectId();
    const local = await getProfile(subject);
    setProfile(local);
    const now = dateKey(new Date());
    setToday(now);
    if (!local) return null;
    const rows = await getVerifiedActivity(local.id, '2000-01-01', now);
    setTotals(rows.map(row => ({ localDate: row.local_date, steps: row.steps, goal: row.goal_steps })));
    return local;
  }, []);

  const sync = useCallback(async (requestAccess: boolean) => {
    setSyncing(true); setError('');
    try {
      const local = await load();
      if (!local) return;
      const result = await syncRecentHistory(local.id, local.dailyStepGoal, requestAccess);
      setAccess(result.access);
      if (result.access === 'granted') setRequestDenied(false); else if (requestAccess) setRequestDenied(result.access === 'denied');
      if (result.error) setError('Could not refresh from Health Connect. Showing what is saved on this phone.');
      else if (result.access === 'granted') setLastSync(Date.now());
      const fresh = await load();
      // Keep opted-in shared totals current; failures are silent and never block the app.
      if (fresh && result.access === 'granted' && (await getApiToken())) {
        try { if ((await getSharing()).enabled) { const rows = await getVerifiedActivity(fresh.id, '2000-01-01', dateKey(new Date())); await pushSharedSteps(rows.map(row => ({ localDate: row.local_date, steps: row.steps })), dateKey(new Date())); } } catch { /* offline */ }
      }
    } catch {
      setError('Could not refresh. Showing what is saved on this phone.');
    } finally { setSyncing(false); for (const reload of reloaders) void reload().catch(() => null); }
  }, [load]);
  const refresh = useCallback(async (requestAccess = false, automatic = false) => {
    const outcome = await gate.request(requestAccess, automatic);
    if (outcome !== 'ran') await load().catch(() => null);
  }, [load]);
  useEffect(() => { gateRunners.add(sync); return () => { gateRunners.delete(sync); }; }, [sync]);

  useEffect(() => { reloaders.add(load); return () => { reloaders.delete(load); }; }, [load]);
  // The permission can change in Android settings while Walk is away, so it is re-read from Health Connect itself on every focus and foreground, never trusted from memory or the sync rate limit.
  const recheck = useCallback(async () => { const current = await stepAccess(false); setAccess(current); if (current === 'granted') setRequestDenied(false); return current; }, []);
  useFocusEffect(useCallback(() => { void recheck().then(() => refresh(false, true)); }, [recheck, refresh]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void recheck().then(() => refresh(false, true)); });
    return () => subscription.remove();
  }, [recheck, refresh]);

  return { profile, totals, today, goal: profile?.dailyStepGoal ?? 8000, access, syncing, lastSync, error, requestDenied, refresh: (request = false) => refresh(request, false) };
}
