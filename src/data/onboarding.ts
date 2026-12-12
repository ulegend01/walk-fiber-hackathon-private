import * as SecureStore from 'expo-secure-store';

/**
 * Where a new person is in setup. Nothing stored means "done": people who installed before this existed are never sent through setup
 * or asked for a goal again, and their goals are never overwritten.
 */
export type OnboardingStep = 'goal' | 'tracking' | 'done';
export type OnboardingState = { step: OnboardingStep; returnTo?: string };
const KEY = 'walk.onboarding';

export async function getOnboarding(): Promise<OnboardingState> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw) return { step: 'done' };
    const value = JSON.parse(raw) as OnboardingState;
    return value.step === 'goal' || value.step === 'tracking' ? value : { step: 'done' };
  } catch { return { step: 'done' }; }
}
export async function setOnboarding(state: OnboardingState) {
  await SecureStore.setItemAsync(KEY, JSON.stringify(state), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}
/** The screen a person should be on, so an interrupted setup resumes where it stopped. */
export const stepRoute = (step: OnboardingStep) => (step === 'goal' ? '/setup-goal' : step === 'tracking' ? '/setup-tracking' : '/(tabs)');
