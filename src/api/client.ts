import * as SecureStore from 'expo-secure-store';

import { createAccountEpoch } from '../domain/accountEpoch';

/** Bumped whenever the signed-in account changes, so a slow read started for the previous account can never fill the new account's screens. */
const accountEpoch = createAccountEpoch();
const accountListeners = new Set<() => void>();
/** Screens that keep server data in memory subscribe so they are rebuilt empty the moment the signed-in account changes. */
export function subscribeAccountChange(listener: () => void) { accountListeners.add(listener); return () => { accountListeners.delete(listener); }; }
export function getAccountGeneration() { return accountEpoch.current(); }
// The token is changed FIRST and the generation bumped afterwards: a read that started before the change is then always stale, and a read that starts after it already carries the new token.
function announceAccountChange() { accountEpoch.bump(); accountListeners.forEach(listener => listener()); }
/** Used when a screen must finish its own setup before the rest of the app is told the account changed. */
export function announceAccount() { announceAccountChange(); }

const TOKEN_KEY = 'walk.shared-session-token';
export const API_URL = (process.env.EXPO_PUBLIC_WALK_API_URL ?? '').replace(/\/$/, '');

export type SharedUser = {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  role: 'user' | 'sponsor';
  dailyStepGoal?: number | null;
};

export function isSharedBackendConfigured() {
  return /^https:\/\//.test(API_URL) || /^http:\/\/(10\.|192\.168\.|127\.0\.0\.1|localhost)/.test(API_URL);
}

export async function getApiToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function saveApiToken(token: string, announce = true) {
  await SecureStore.setItemAsync(TOKEN_KEY, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  if (announce) announceAccountChange();
}

export async function clearApiToken() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  announceAccountChange();
}

// Identical reads already on the wire share one request. Several screens ask for the same thing at launch (the account, sharing settings),
// and on a slow connection each duplicate slows the others down.
const inFlightReads = new Map<string, Promise<unknown>>();

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const startedAt = accountEpoch.current(); // taken before any await: a request belongs to the account that was signed in when it was made
  if ((options.method ?? 'GET').toUpperCase() !== 'GET' || options.body) return performRequest<T>(path, options, startedAt);
  const key = `${startedAt}|${await getApiToken() ?? ''}|${path}`;
  const pending = inFlightReads.get(key) as Promise<T> | undefined;
  if (pending) return pending;
  const request = performRequest<T>(path, options, startedAt).finally(() => { inFlightReads.delete(key); });
  inFlightReads.set(key, request);
  return request;
}

async function performRequest<T>(path: string, options: RequestInit, startedAt: number): Promise<T> {
  if (!isSharedBackendConfigured()) throw new Error('Shared Walk services are not configured in this build.');
  const isRead = (options.method ?? 'GET').toUpperCase() === 'GET';
  const token = await getApiToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, signal: controller.signal, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...options.headers } });
  } catch (error) {
    if (isRead && accountEpoch.isStale(startedAt)) return new Promise<T>(() => undefined);
    if (error instanceof Error && error.name === 'AbortError') throw new Error('Walk took too long to respond. Check your connection and try again.');
    throw new Error('Walk could not reach the shared service. Check your connection and try again.');
  } finally { clearTimeout(timeout); }
  const payload = await response.json().catch(() => ({}));
  // A read that began under another account is dropped silently: it never resolves, so no screen can render the previous account's data.
  if (isRead && accountEpoch.isStale(startedAt)) return new Promise<T>(() => undefined);
  if (!response.ok) {
    const error = new Error(payload.error ?? `Walk service returned ${response.status}.`);
    Object.assign(error, { status: response.status });
    throw error;
  }
  return payload as T;
}

/** Signs in or registers. `setup` runs after the session is stored but BEFORE the app is told the account changed, so the local profile always exists by the time any screen reacts. */
export async function authenticateSharedAccount(mode: 'register' | 'login', input: Record<string, string>, setup?: (user: SharedUser) => Promise<void>) {
  const result = await apiRequest<{ token: string; user: SharedUser }>(`/v1/auth/${mode}`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  await saveApiToken(result.token, false);
  try { await setup?.(result.user); } finally { announceAccountChange(); }
  return result.user;
}

/** True when this phone holds a saved session. Answers instantly, with no network call, so screens can avoid showing "sign in" to someone whose session is still being restored. */
export async function hasSavedSession() { return Boolean(await getApiToken()); }

export async function getSharedUser() {
  if (!(await getApiToken())) return null;
  try {
    return (await apiRequest<{ user: SharedUser }>('/v1/me')).user;
  } catch (error) {
    if ((error as Error & { status?: number }).status === 401) {
      await clearApiToken();
      return null;
    }
    throw error;
  }
}

export async function syncAttestedHealthActivity(
  records: readonly {
    recordId: string;
    dataOrigin: string;
    recordingMethod: number;
    startTime: string;
    endTime: string;
    count: number;
  }[],
  timezone: string,
  attestationToken: string
) {
  const { nonce } = await apiRequest<{ nonce: string }>('/v1/activity/nonce', { method: 'POST', body: '{}' });
  return apiRequest<{ acceptedDays: number; evidenceHash: string }>('/v1/activity/sync', {
    method: 'POST',
    headers: { 'x-walk-attestation': attestationToken },
    body: JSON.stringify({ nonce, source: 'health-connect', timezone, records }),
  });
}
