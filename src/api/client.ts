import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'walk.shared-session-token';
const API_URL = (process.env.EXPO_PUBLIC_WALK_API_URL ?? '').replace(/\/$/, '');

export type SharedUser = {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  role: 'user' | 'sponsor';
};

export function isSharedBackendConfigured() {
  return /^https:\/\//.test(API_URL) || /^http:\/\/(10\.|192\.168\.|127\.0\.0\.1|localhost)/.test(API_URL);
}

export async function getApiToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function saveApiToken(token: string) {
  await SecureStore.setItemAsync(TOKEN_KEY, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearApiToken() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!isSharedBackendConfigured()) throw new Error('Shared Walk services are not configured in this build.');
  const token = await getApiToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, signal: controller.signal, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...options.headers } });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('Walk took too long to respond. Check your connection and try again.');
    throw new Error('Walk could not reach the shared service. Check your connection and try again.');
  } finally { clearTimeout(timeout); }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error ?? `Walk service returned ${response.status}.`);
    Object.assign(error, { status: response.status });
    throw error;
  }
  return payload as T;
}

export async function authenticateSharedAccount(mode: 'register' | 'login', input: Record<string, string>) {
  const result = await apiRequest<{ token: string; user: SharedUser }>(`/v1/auth/${mode}`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  await saveApiToken(result.token);
  return result.user;
}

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
