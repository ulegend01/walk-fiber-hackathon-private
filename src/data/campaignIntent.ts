import * as SecureStore from 'expo-secure-store';

/** The campaign a person was looking at when they were asked to create an account. Kept on the phone so it survives sign-up, permission prompts and app restarts. */
const KEY = 'walk.campaign-intent';
const SAFE = /^chl_[a-z0-9-]{8,80}$/;
export async function rememberCampaignIntent(id: string) { if (SAFE.test(id)) await SecureStore.setItemAsync(KEY, id); }
export async function peekCampaignIntent(): Promise<string | null> { const v = await SecureStore.getItemAsync(KEY).catch(() => null); return v && SAFE.test(v) ? v : null; }
export async function clearCampaignIntent() { await SecureStore.deleteItemAsync(KEY).catch(() => undefined); }
