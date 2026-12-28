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

/**
 * Why a staff session ended (sessions plan D12, the `end_reason` on its row) -> the `code`
 * the server sends with its 401 and the web sign-in page explains.
 *
 * Kept apart from SESSION_END_CODES on purpose: the phone keeps one message per key of that
 * table. A phone that has no message for one of these codes reads it as a session that ended
 * without a stated reason ('unknown') and signs out with its plain "session has ended" words.
 */
export const STAFF_SESSION_END_CODES = {
  /** Signed out on this device. */
  signed_out: 'SIGNED_OUT',
  /** Ended from another of the person's devices, or by their own password change or reset. */
  ended_by_you: 'ENDED_BY_YOU',
  /** Ended by an admin (sign-out by an admin, denial, a two-step reset). */
  ended_by_admin: 'ENDED_BY_ADMIN',
  /** No activity for the idle time (browsers). */
  idle: 'SIGNED_OUT_IDLE',
  /** The session's absolute end passed. */
  max_age: 'SESSION_MAX_AGE',
} as const;

export type StaffSessionEndReason = keyof typeof STAFF_SESSION_END_CODES;
export type StaffSessionEndCode = (typeof STAFF_SESSION_END_CODES)[StaffSessionEndReason];

/** Every `code` a 401 for an ended session can carry. */
export type AnySessionEndCode = SessionEndCode | StaffSessionEndCode;

/** The code for a reason of either table. */
export function sessionEndCode(reason: SessionEndReason | StaffSessionEndReason): AnySessionEndCode {
  return Object.prototype.hasOwnProperty.call(SESSION_END_CODES, reason)
    ? SESSION_END_CODES[reason as SessionEndReason]
    : STAFF_SESSION_END_CODES[reason as StaffSessionEndReason];
}

/** True for a code of either table (anything else, junk included, is false). */
export function isSessionEndCode(code: unknown): code is AnySessionEndCode {
  if (typeof code !== 'string') return false;
  return (
    (Object.values(SESSION_END_CODES) as string[]).includes(code) ||
    (Object.values(STAFF_SESSION_END_CODES) as string[]).includes(code)
  );
}
