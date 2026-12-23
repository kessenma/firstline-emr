// Why the server ended a session. GET /api/user/{id} answers 401 with
// `{ error: 'Unauthorized', code }` (code from SESSION_END_CODES) when it can
// tell; the phone turns the code back into a reason and says why it signed out.

/** Reason -> the `code` the server sends with its 401. */
export const SESSION_END_CODES = {
  /** No token, or one that is invalid or expired. */
  expired: 'SESSION_EXPIRED',
  /** The account the token belongs to no longer exists. */
  removed: 'ACCOUNT_REMOVED',
  /** The account is not approved (pending or denied). */
  not_approved: 'ACCOUNT_NOT_APPROVED',
  /** The token's version is old: password changed, denial, or signed out on all devices. */
  signed_out_elsewhere: 'SIGNED_OUT_ELSEWHERE',
  /**
   * The app's data shape is older than the server's (./dataShape.ts): the app has to be
   * updated. Also sent with the 426 a sign-in from such an app gets.
   */
  too_old: 'APP_TOO_OLD',
} as const;

/**
 * The `code` for a session of an app whose data shape is older than the server's. A phone
 * built before this reason had a message reads it as a session that ended without a stated
 * reason.
 */
export const APP_TOO_OLD_CODE = SESSION_END_CODES.too_old;

export type SessionEndReason = keyof typeof SESSION_END_CODES;
export type SessionEndCode = (typeof SESSION_END_CODES)[SessionEndReason];

/** The reason a 401 `code` stands for, or null for anything else. */
export function sessionEndReasonFromCode(code: unknown): SessionEndReason | null {
  if (typeof code !== 'string') return null;
  for (const [reason, value] of Object.entries(SESSION_END_CODES)) {
    if (value === code) return reason as SessionEndReason;
  }
  return null;
}
