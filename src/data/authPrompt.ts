import type { Href } from 'expo-router';

/** Why an account is needed, in words an ordinary user understands. Used by the contextual account prompt. */
export const ACCOUNT_REASONS = {
  friends: 'Sign up to add friends.',
  community: 'Sign up to join communities.',
  campaign: 'Sign up to join this campaign.',
  invitation: 'Sign up to join this community.',
  sharing: 'Sign up to share steps. You choose what is shared.',
  general: 'Sign up to connect with friends.',
} as const;
export type AccountReason = keyof typeof ACCOUNT_REASONS;

/** Link to the account screen that returns the person to what they were doing once they have signed in or registered. */
export function accountHref(reason: AccountReason, returnTo: string, mode: 'register' | 'login' = 'register'): Href {
  return { pathname: '/auth', params: { mode, reason, returnTo } } as Href;
}

/** Only in-app paths are accepted as a return target, so a crafted link cannot send someone elsewhere. */
export function safeReturnTo(value: unknown): string | null {
  return typeof value === 'string' && /^\/[A-Za-z0-9_()\/\[\]\-.]*$/.test(value) && !value.startsWith('//') ? value : null;
}
