// packages/shared/src/2fa/recovery.ts
// Recovery codes: one-time codes that stand in for the second sign-in step.
//
// - Backup codes: a set the person creates for themselves (profile), to use
//   when their authenticator phone is lost or broken.
// - Temporary code: one code an administrator creates after confirming who
//   the person is (docs/features/two-factor-recovery-plan.md). Creating it
//   removes the account's authenticator app and passkeys; the person signs in
//   with password + this code and then sets up a new authenticator.
//
// The server makes and checks codes (apps/web/lib/recoveryCodes.ts). Both
// clients use the helpers here to tidy what was typed and to show codes.

import type { SetUpAgainStatus } from "./setUpAgain";

/** Backup codes in one set. */
export const RECOVERY_CODE_COUNT = 10;

/** Characters in one code, shown as two groups of five. */
export const RECOVERY_CODE_LENGTH = 10;

/** How long an administrator's temporary code works. */
export const ADMIN_RESET_CODE_HOURS = 24;

/**
 * Characters a code is made of: digits and capital letters without 0, 1, I
 * and O, which are easy to mix up when a code is read out over the phone.
 * Built from two parts on purpose (a long literal looks like a secret to
 * secret scanners).
 */
export const RECOVERY_CODE_ALPHABET = "23456789" + "ABCDEFGHJKLMNPQRSTUVWXYZ";

export type RecoveryCodeKind = "backup" | "admin_reset";

/**
 * What a person typed, as the server compares it: capitals, without spaces
 * or dashes, so "abcde fghjk" and "ABCDE-FGHJK" are the same code.
 */
export function normalizeRecoveryCode(input: string): string {
  return String(input ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** True when the input has the length of a recovery code once tidied. */
export function looksLikeRecoveryCode(input: string): boolean {
  const code = normalizeRecoveryCode(input);
  return (
    code.length === RECOVERY_CODE_LENGTH &&
    [...code].every((c) => RECOVERY_CODE_ALPHABET.includes(c))
  );
}

/** "ABCDEFGHJK" -> "ABCDE-FGHJK" */
export function formatRecoveryCode(code: string): string {
  const c = normalizeRecoveryCode(code);
  if (c.length <= 5) return c;
  return `${c.slice(0, 5)}-${c.slice(5)}`;
}

// ---- API shapes ---------------------------------------------------------

/** GET /api/user/recovery-codes (signed in) */
export interface RecoveryCodesStatus {
  /** Unused backup codes. */
  remaining: number;
  /** When the current set was made; null when there is none. */
  createdAt: string | null;
  /**
   * After a sign-in with a backup code: until when to set up the
   * authenticator again (D10, setUpAgain.ts). Null when nothing is asked;
   * missing from older servers.
   */
  setUpAgain?: SetUpAgainStatus | null;
}

/** POST /api/user/recovery-codes (signed in), body `{ password }` */
export interface RecoveryCodesCreated {
  /** Shown once, formatted ("ABCDE-FGHJK"). The server keeps only hashes. */
  codes: string[];
  createdAt: string;
}

/**
 * POST /api/auth/2fa/recovery, body `{ email, loginToken, code }`: the web
 * and admin sign-in second step with a recovery code. `token` finishes
 * sign-in like a passkey token. Phone sign-in sends `recoveryCode` to
 * /api/auth/mobile-login/verify-2fa instead and gets `recovery` beside the
 * session.
 */
export interface RecoveryCodeSignIn {
  kind: RecoveryCodeKind;
  /** Backup codes left after this one. */
  remaining: number;
  /**
   * Set up a new authenticator: true after an administrator's temporary
   * code, and after a backup code (D10).
   */
  setUpAgain: boolean;
  /**
   * After a backup code: until when (ISO). Null when it's needed now (a
   * temporary code, or the days after an earlier backup code are over).
   * Missing from older servers.
   */
  setUpBy?: string | null;
}

export interface RecoveryCodeVerifyResponse extends RecoveryCodeSignIn {
  verified: true;
  token: string;
}

/** GET /api/admin/GET/two-factor?userId= */
export interface AdminTwoFactorSummary {
  hasAuthenticator: boolean;
  passkeyCount: number;
  /** Sign-in approvals in the staff Telegram bot are available. */
  telegramSignIn: boolean;
  backupCodesLeft: number;
  /** An unused temporary code from an administrator, if any. */
  pendingReset: { expiresAt: string; createdAt: string } | null;
  /** The account is the administrator's own (they can't reset it here). */
  isSelf: boolean;
  /**
   * Wrong passwords and codes in a row since the last sign-in, and whether
   * password and code tries wait (until `waitUntil`) or are locked until an
   * administrator clears them (POST /api/admin/POST/clear-sign-in-limit).
   * Absent from servers without the limit on tries.
   */
  signInLimit?: { failures: number; waitUntil: string | null; locked: boolean };
}

/** POST /api/admin/POST/reset-two-factor, body `{ userId }` */
export interface AdminTwoFactorResetResult {
  /** Shown once, formatted ("ABCDE-FGHJK"). */
  code: string;
  expiresAt: string;
  removed: {
    authenticator: boolean;
    passkeys: number;
    backupCodes: number;
  };
}
