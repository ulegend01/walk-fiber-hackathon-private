import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const KEY = 'walk.install-id';

/**
 * A random, app-scoped identifier created on first use. It is not derived from any hardware identifier,
 * is not an advertising ID, and is only sent when the user shares activity for a sponsored reward.
 * It survives signing in to a different account, which lets the server stop one app install from backing
 * several reward accounts. It does NOT survive reinstalling Walk or clearing its data.
 */
export async function getInstallId() {
  const existing = await SecureStore.getItemAsync(KEY);
  if (existing && /^[a-f0-9]{32}$/.test(existing)) return existing;
  const bytes = Crypto.getRandomBytes(16);
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY, id, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  return id;
}
