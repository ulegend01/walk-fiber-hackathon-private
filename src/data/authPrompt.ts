import type { Href } from 'expo-router';

/** Why an account is needed, in words an ordinary user understands. Used by the contextual account prompt. */
export const ACCOUNT_REASONS = {
  friends: 'Create your Walk account to add friends and compare your week with them.',
  community: 'Create your Walk account to join communities, see shared totals and take part in group challenges.',
  campaign: 'Create your Walk account to join this campaign. You will come straight back to it.',
  invitation: 'Create your Walk account to use an invitation and join the community.',
  sharing: 'Create your Walk account to share your daily steps with friends and communities. You choose what is shared.',
  general: 'Create your Walk account to connect with friends and communities.',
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
