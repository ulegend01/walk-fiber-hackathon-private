import type { ProfileInput } from './models';

const HANDLE_PATTERN = /^[a-z0-9_]{3,20}$/;

export type ProfileValidationResult =
  | { valid: true; value: ProfileInput }
  | { valid: false; errors: string[] };

export function validateProfileInput(input: ProfileInput): ProfileValidationResult {
  const value: ProfileInput = {
    handle: input.handle.trim().toLowerCase(),
    displayName: input.displayName.trim(),
    bio: input.bio.trim(),
    dailyStepGoal: Math.round(input.dailyStepGoal),
    avatarUri: input.avatarUri?.trim() || null,
  };
  const errors: string[] = [];

  if (!HANDLE_PATTERN.test(value.handle)) {
    errors.push('Handle must be 3–20 characters using lowercase letters, numbers, or underscores.');
  }
  if (value.displayName.length < 2 || value.displayName.length > 40) {
    errors.push('Display name must be 2–40 characters.');
  }
  if (value.bio.length > 160) errors.push('Bio must be at most 160 characters.');
  if (value.dailyStepGoal < 1_000 || value.dailyStepGoal > 100_000) {
    errors.push('Daily step goal must be between 1,000 and 100,000.');
  }

  return errors.length === 0 ? { valid: true, value } : { valid: false, errors };
}
