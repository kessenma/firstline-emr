// apps/mobile/src/utils/admin/twoFactorReset.ts
//
// The admin Password Reset section's two-factor part: a few short lines about a person's
// second sign-in step (GET /api/admin/GET/two-factor), and the wording around resetting it
// (POST /api/admin/POST/reset-two-factor), which gives the administrator one temporary code.
// Pure, so the wording can be tested.

import {
  ADMIN_RESET_CODE_HOURS,
  type AdminTwoFactorSummary,
} from '@firstline/shared/2fa';
import { isDemoBlockedError } from '../demoBlocked';

export const RESET_SELF_NOTE = 'Ask another administrator to reset your own.';

export const RESET_CONFIRM_LABEL =
  'I confirmed who this person is, in person, on a video call, or on a phone number already on file.';

export const RESET_GIVE_CODE_LINE = 'Give this code to the person. It is shown only once.';

/** What a reset does, in plain words, for the confirmation. */
export function resetExplanation(name: string): string {
  const who = name.trim() || 'This person';
  return (
    `${who}'s authenticator app, passkeys and backup codes stop working, and they are signed ` +
    `out everywhere. You get a temporary code for them. It works once, within ` +
    `${ADMIN_RESET_CODE_HOURS} hours, and then they set up a new authenticator.`
  );
}

const yesNo = (v: boolean) => (v ? 'yes' : 'no');

/** The summary as a few short lines. `formatTime` turns an ISO time into local text. */
export function twoFactorSummaryLines(
  summary: AdminTwoFactorSummary,
  formatTime: (iso: string) => string,
): string[] {
  const lines = [
    `Authenticator app: ${yesNo(summary.hasAuthenticator)}`,
    `Passkeys: ${summary.passkeyCount}`,
    `Telegram sign-in: ${yesNo(summary.telegramSignIn)}`,
    `Backup codes left: ${summary.backupCodesLeft}`,
  ];
  if (summary.pendingReset) {
    lines.push(`Temporary code waiting until ${formatTime(summary.pendingReset.expiresAt)}`);
  }
  return lines;
}

/** True when the answer has the fields the section shows. */
export function isTwoFactorSummary(value: unknown): value is AdminTwoFactorSummary {
  const v = value as Partial<AdminTwoFactorSummary> | null | undefined;
  return (
    !!v &&
    typeof v.hasAuthenticator === 'boolean' &&
    typeof v.passkeyCount === 'number' &&
    typeof v.telegramSignIn === 'boolean' &&
    typeof v.backupCodesLeft === 'number' &&
    typeof v.isSelf === 'boolean'
  );
}

/**
 * The text to show for a failed admin request. adminApi throws the raw response body as the
 * message; this takes its `error` (or `message`) field, the demo's plain text, or a fallback.
 */
export function adminErrorText(error: unknown, fallback: string): string {
  if (isDemoBlockedError(error)) return error.message;
  const raw = error instanceof Error ? error.message : '';
  try {
    const body = JSON.parse(raw);
    const text = typeof body?.error === 'string' ? body.error : body?.message;
    if (typeof text === 'string' && text.trim()) return text;
  } catch {
    // not JSON
  }
  return fallback;
}
