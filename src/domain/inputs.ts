/** Input normalisation shared by every screen. Passwords are deliberately never touched: spaces may be part of one. */
export const normalizeEmail = (value: string) => value.trim().toLowerCase();
export const normalizeHandle = (value: string) => value.trim().replace(/^@+/, '').toLowerCase();
export const normalizeName = (value: string) => value.trim().replace(/\s+/g, ' ');
/** Invitation codes are pasted: drop any whitespace or line breaks the paste brought along. */
export const normalizeCode = (value: string) => value.replace(/\s+/g, '');

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const HANDLE_RULE = /^[a-z0-9_]{3,20}$/;

/** First problem with a sign-in or registration form, in plain words, or null when it can be submitted. */
export function authProblem(mode: 'register' | 'login', input: { email: string; password: string; displayName?: string; handle?: string }): string | null {
  const email = normalizeEmail(input.email);
  if (!email) return 'Enter your email address.';
  if (!EMAIL_PATTERN.test(email)) return 'That email address does not look right. Check for typos.';
  if (mode === 'register') {
    if (normalizeName(input.displayName ?? '').length < 2) return 'Enter your name (at least 2 characters).';
    const handle = normalizeHandle(input.handle ?? '');
    if (!HANDLE_RULE.test(handle)) return 'Choose a username of 3 to 20 characters using lowercase letters, numbers or underscores.';
    if (input.password.length < 10) return 'Choose a password of at least 10 characters.';
  } else if (!input.password) return 'Enter your password.';
  return null;
}
