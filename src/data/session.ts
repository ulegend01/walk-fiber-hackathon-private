import * as SecureStore from 'expo-secure-store';

const SESSION_KEY = 'walk.local-session-id';

function createLocalSubjectId() {
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
export async function getOrCreateLocalSubjectId() {
  const existing = await SecureStore.getItemAsync(SESSION_KEY);
  if (existing) return existing;

  const created = createLocalSubjectId();
  await SecureStore.setItemAsync(SESSION_KEY, created, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return created;
}
