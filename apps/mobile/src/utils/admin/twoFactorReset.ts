// apps/mobile/src/utils/admin/twoFactorReset.ts
//
// The admin Password Reset section's two-factor part: a few short lines about a person's
// second sign-in step (GET /api/admin/GET/two-factor), and the wording around resetting it
// (POST /api/admin/POST/reset-two-factor), which gives the administrator one temporary code.
// The organization setting decides what the section offers (twoFactorResetMode): a reset, a
// request for a second administrator, approving one, making the code, or nothing (resets
// off). Pure, so the wording can be tested.

import {
  ADMIN_RESET_CODE_HOURS,
  TWO_FACTOR_RESET_REQUEST_HOURS,
  type AdminTwoFactorPolicySummary,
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

/** Under the reset button when the person has nothing set up (the web says the same). */
export const NO_SECOND_STEP_HINT =
  'This account has no second step set up. A reset still makes a temporary code.';

/** True when the person has no authenticator, passkey, backup code or waiting code. */
export function hasNoSecondStep(summary: AdminTwoFactorSummary): boolean {
  return (
    !summary.hasAuthenticator &&
    summary.passkeyCount === 0 &&
    summary.backupCodesLeft === 0 &&
    !summary.pendingReset
  );
}

/**
 * One line on the account's wrong sign-in tries in a row, or null when there are none. The
 * same words as the web's Two-factor card (TwoFactorResetCard.tsx `signInLimitLine`).
 */
export function signInLimitLine(
  limit: AdminTwoFactorSummary['signInLimit'],
  formatTime: (iso: string) => string,
): string | null {
  if (!limit || (limit.failures === 0 && !limit.locked && !limit.waitUntil)) return null;
  const tries = `${limit.failures} wrong password or code ${limit.failures === 1 ? 'try' : 'tries'} in a row`;
  if (limit.locked) return `Sign-in is locked after ${tries}.`;
  if (limit.waitUntil) return `Sign-in tries wait until ${formatTime(limit.waitUntil)} after ${tries}.`;
  return `${tries} since the last sign-in.`;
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

/** What the section offers for the person found, from the summary and the setting. */
export type TwoFactorResetMode =
  | 'off' // resets are turned off for the organization
  | 'self' // the administrator's own account
  | 'reset' // any administrator: reset at once
  | 'ask' // two administrators: ask a second one
  | 'decide' // two administrators: approve or decline another's request
  | 'makeCode' // two administrators: approved, make the temporary code
  | 'waiting'; // two administrators: open request this administrator can't act on

export function twoFactorResetMode(
  summary: AdminTwoFactorSummary & AdminTwoFactorPolicySummary,
): TwoFactorResetMode {
  // Servers older than the setting send no policy: they behave like "any_admin".
  const policy = summary.policy ?? 'any_admin';
  if (policy === 'off') return 'off';
  if (summary.isSelf) return 'self';
  if (policy === 'any_admin') return 'reset';
  const request = summary.request;
  if (request && (request.status === 'pending' || request.status === 'approved')) {
    if (request.canDecide) return 'decide';
    if (request.canMakeCode) return 'makeCode';
    return 'waiting';
  }
  return 'ask';
}

/** For the request confirmation (two administrators). */
export function askExplanation(name: string): string {
  const who = name.trim() || 'this person';
  return (
    `Another administrator is asked to approve within ${TWO_FACTOR_RESET_REQUEST_HOURS} hours. ` +
    `When they do, ${who}'s authenticator app, passkeys and backup codes stop working, they are ` +
    'signed out everywhere, and you can make one temporary code for them.'
  );
}

/** For the approval confirmation (two administrators). */
export function approveExplanation(asker: string | null | undefined): string {
  return (
    `${asker?.trim() || 'Another administrator'} confirmed who this person is and asked. ` +
    'Approving resets it now: their authenticator app, passkeys and backup codes stop working, ' +
    'and they are signed out everywhere. Then the administrator who asked, or you, can make the ' +
    `temporary code within ${TWO_FACTOR_RESET_REQUEST_HOURS} hours.`
  );
}
