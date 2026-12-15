// @firstline/shared/user — rules for choosing a new password and the shape of
// the signed-in "Change password" request (POST /api/user/change-password).
// The web form, the phone sheet and the server use the same rule as the
// forgot-password reset: at least 8 characters, at least one number.

export const NEW_PASSWORD_MIN_LENGTH = 8;

/** One line for the form, under the new-password field. */
export const NEW_PASSWORD_RULE = 'At least 8 characters, with at least one number.';

/** Path under the server's /api base. */
export const CHANGE_PASSWORD_PATH = '/user/change-password';

/** Wrong current passwords allowed per account before a 15-minute wait. */
export const CHANGE_PASSWORD_MAX_WRONG = 5;
export const CHANGE_PASSWORD_WAIT_MINUTES = 15;

/** Why this new password can't be used, or null when it can. */
export function newPasswordProblem(password: string): string | null {
  if (password.length < NEW_PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${NEW_PASSWORD_MIN_LENGTH} characters`;
  }
  if (!/[0-9]/.test(password)) return 'Password must contain at least one number';
  return null;
}

export interface ChangePasswordFields {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

/**
 * The first problem with the form as filled in (checked before sending), or
 * null when it can be sent.
 */
export function changePasswordFormProblem(fields: ChangePasswordFields): string | null {
  if (!fields.currentPassword) return 'Enter your current password';
  const problem = newPasswordProblem(fields.newPassword);
  if (problem) return problem;
  if (fields.newPassword !== fields.confirmPassword) return 'The new passwords do not match';
  if (fields.newPassword === fields.currentPassword) {
    return 'Choose a password different from your current one';
  }
  return null;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface ChangePasswordResponse {
  ok: boolean;
  message: string;
  /**
   * For a phone (Bearer) request: the phone's new session token. The change
   * ends every other session, including the token the request was sent with.
   */
  authToken?: string;
}
