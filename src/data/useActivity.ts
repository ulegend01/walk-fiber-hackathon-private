import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { getProfile, getVerifiedActivity } from './database';
import { getApiToken } from '../api/client';
import { getOrCreateLocalSubjectId } from './session';
import { getSharing, pushSharedSteps } from './social';
import { dateKey, type DayTotal, type UserProfile } from '../domain';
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
  refresh: (requestAccess?: boolean) => Promise<void>;
};

/** Loads the local profile and stored history, then syncs recent days from Health Connect (at most once a minute automatically). */
/** One sync at a time across every screen that uses this hook: concurrent syncs collide on the local database transaction. */
const shared = { busy: false, lastAuto: 0, queued: false, queuedAccess: false };
/** Every screen showing activity re-reads the stored history when any sync finishes, so Home, Activity and Profile never disagree. */
const reloaders = new Set<() => Promise<unknown>>();
/** Any mounted screen can run the queued follow-up sync. */
const runners = new Set<(requestAccess: boolean) => Promise<void>>();

export function useActivity(): ActivityState {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [totals, setTotals] = useState<DayTotal[]>([]);
  const [access, setAccess] = useState<StepAccess | 'unknown'>('unknown');
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [error, setError] = useState('');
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

  const refresh = useCallback(async (requestAccess = false, automatic = false) => {
    if (shared.busy) {
      // A request arriving mid-sync is never dropped: one follow-up run is queued (keeping a permission request), then every screen reloads.
      if (!automatic) { shared.queued = true; shared.queuedAccess = shared.queuedAccess || requestAccess; }
      await load().catch(() => null); return;
    }
    if (automatic && Date.now() - shared.lastAuto < 60_000) { await load().catch(() => null); return; }
    shared.busy = true;
    if (automatic) shared.lastAuto = Date.now();
    setSyncing(true); setError('');
    try {
      const local = await load();
      if (!local) return;
      const result = await syncRecentHistory(local.id, local.dailyStepGoal, requestAccess);
      setAccess(result.access);
      if (result.error) setError('Could not refresh from Health Connect. Showing what is saved on this phone.');
      else if (result.access === 'granted') setLastSync(Date.now());
      const fresh = await load();
      // Keep opted-in shared totals current; failures are silent and never block the app.
      if (fresh && result.access === 'granted' && (await getApiToken())) {
        try { if ((await getSharing()).enabled) { const rows = await getVerifiedActivity(fresh.id, '2000-01-01', dateKey(new Date())); await pushSharedSteps(rows.map(row => ({ localDate: row.local_date, steps: row.steps })), dateKey(new Date())); } } catch { /* offline */ }
      }
    } catch {
      setError('Could not refresh. Showing what is saved on this phone.');
    } finally {
      shared.busy = false; setSyncing(false);
      for (const reload of reloaders) void reload().catch(() => null);
      if (shared.queued) { const access = shared.queuedAccess; shared.queued = false; shared.queuedAccess = false; const [run] = runners; if (run) void run(access); }
    }
  }, [load]);

  useEffect(() => {
    const run = (request: boolean) => refresh(request, false);
    reloaders.add(load); runners.add(run);
    return () => { reloaders.delete(load); runners.delete(run); };
  }, [load, refresh]);
  useFocusEffect(useCallback(() => { void refresh(false, true); }, [refresh]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(false, true); });
    return () => subscription.remove();
  }, [refresh]);
  useEffect(() => { void stepAccess(false).then(setAccess); }, []);

  return { profile, totals, today, goal: profile?.dailyStepGoal ?? 8000, access, syncing, lastSync, error, refresh: (request = false) => refresh(request, false) };
}
