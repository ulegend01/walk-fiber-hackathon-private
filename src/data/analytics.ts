import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';

import { API_URL, apiRequest, isSharedBackendConfigured } from '../api/client';
import { getDatabase } from './database';
import { getInstallId } from './install';

/**
 * Lightweight product events: which step of setup was reached, which screen was opened, why a sync failed. Never health records, step counts, dates of
 * activity, location, invoices, passwords, tokens or free text: props use a short allow-list of keys with short safe values, and the server drops the rest.
 *
 * Delivery survives closing the app and losing the connection: every event is written to a small queue on the phone first (with a random id), sent in
 * batches, and removed only after the server confirms. Resending is harmless because the server ignores an id it already has. Failures stay silent.
 */
export const APP_VERSION = Constants.expoConfig?.version ?? 'unknown';
export const APP_BUILD = Number(Constants.expoConfig?.android?.versionCode ?? 0) || undefined;
const sessionId = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
const MAX_QUEUE = 300; const BATCH = 40; const MAX_ATTEMPTS = 8; const SAFE = /^[A-Za-z0-9 _.:/-]{0,40}$/; const KEYS = new Set(['screen', 'kind', 'reason', 'version', 'status', 'source', 'code']);
type Props = Record<string, string | number | boolean>;
let ready: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null; let flushing = false; let failures = 0;

function setup() {
  ready ??= getDatabase().then(db => db.execAsync('CREATE TABLE IF NOT EXISTS analytics_queue (event_id TEXT PRIMARY KEY, name TEXT NOT NULL, session_id TEXT, at TEXT NOT NULL, props TEXT, attempts INTEGER NOT NULL DEFAULT 0)'));
  return ready;
}
const clean = (props?: Props) => Object.fromEntries(Object.entries(props ?? {}).filter(([key, value]) => KEYS.has(key) && (typeof value !== 'string' || SAFE.test(value))));
const newId = () => `e${Array.from(Crypto.getRandomBytes(10), byte => byte.toString(16).padStart(2, '0')).join('')}`;

function schedule(delay: number) { if (!timer) timer = setTimeout(() => { timer = null; void flush(); }, delay); }

export async function flush() {
  if (flushing || !API_URL || !isSharedBackendConfigured()) return;
  flushing = true;
  try {
    await setup(); const db = await getDatabase();
    const rows = await db.getAllAsync<{ event_id: string; name: string; session_id: string; at: string; props: string | null; attempts: number }>('SELECT * FROM analytics_queue ORDER BY at LIMIT ?', BATCH);
    if (!rows.length) return;
    const events = rows.map(row => ({ eventId: row.event_id, name: row.name, sessionId: row.session_id, at: row.at, props: row.props ? JSON.parse(row.props) as Props : undefined }));
    try {
      await apiRequest('/v1/events', { method: 'POST', body: JSON.stringify({ installId: await getInstallId(), appVersion: APP_VERSION, build: APP_BUILD, events }) });
      failures = 0;
      await db.runAsync(`DELETE FROM analytics_queue WHERE event_id IN (${rows.map(() => '?').join(',')})`, ...rows.map(row => row.event_id));
      if (rows.length === BATCH) schedule(500);
    } catch {
      failures += 1;
      await db.runAsync(`UPDATE analytics_queue SET attempts=attempts+1 WHERE event_id IN (${rows.map(() => '?').join(',')})`, ...rows.map(row => row.event_id));
      await db.runAsync('DELETE FROM analytics_queue WHERE attempts>=?', MAX_ATTEMPTS);
      schedule(Math.min(300_000, 5_000 * 2 ** Math.min(failures, 6)));
    }
  } catch { /* analytics must never disturb the app */ } finally { flushing = false; }
}

export function track(name: string, props?: Props) {
  if (!API_URL) return;
  void (async () => {
    try {
      await setup(); const db = await getDatabase();
      await db.runAsync('INSERT OR IGNORE INTO analytics_queue (event_id,name,session_id,at,props) VALUES (?,?,?,?,?)', newId(), name, sessionId, new Date().toISOString(), JSON.stringify(clean(props)));
      await db.runAsync('DELETE FROM analytics_queue WHERE event_id IN (SELECT event_id FROM analytics_queue ORDER BY at DESC LIMIT -1 OFFSET ?)', MAX_QUEUE);
      schedule(3000);
    } catch { /* silent */ }
  })();
}

/** A short code for an error: never its message, which could contain addresses, ids or text typed by the person. */
export function errorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/took too long|timeout|abort/i.test(message)) return 'timeout';
  if (/network|fetch|connection|offline/i.test(message)) return 'network';
  if (/permission|denied|not allowed/i.test(message)) return 'permission';
  if (/unavailable|not available/i.test(message)) return 'unavailable';
  if (/not configured/i.test(message)) return 'not_configured';
  if (/linked to another|another account/i.test(message)) return 'device_linked';
  if (/401|session|sign in/i.test(message)) return 'auth';
  return 'unknown';
}

const FIRST_KEY = 'walk.first-launch'; const LAST_OPEN_KEY = 'walk.last-open';
/** Starts delivery and the launch events. First launch is recorded once per install; later opens say whether the person is returning. */
export async function startAnalytics() {
  try {
    const first = !(await SecureStore.getItemAsync(FIRST_KEY));
    if (first) { await SecureStore.setItemAsync(FIRST_KEY, new Date().toISOString()); track('first_launch'); }
    track('app_open', { kind: first ? 'first' : 'return' });
    await SecureStore.setItemAsync(LAST_OPEN_KEY, String(Date.now()));
  } catch { /* silent */ }
  void flush();
  let leftAt = 0;
  AppState.addEventListener('change', next => {
    if (next === 'background' || next === 'inactive') { leftAt = Date.now(); void flush(); }
    else if (next === 'active') {
      // Coming back after half an hour away is a new visit; a quick switch to another app is not.
      if (leftAt && Date.now() - leftAt > 30 * 60_000) track('app_open', { kind: 'return' });
      void flush();
    }
  });
}
