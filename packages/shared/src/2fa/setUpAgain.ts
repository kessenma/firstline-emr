// packages/shared/src/2fa/setUpAgain.ts
// Setting up the authenticator again after a sign-in with a backup code (D10 in
// docs/features/two-factor-recovery-plan.md).
//
// Signing in with a backup code starts SET_UP_AGAIN_DAYS to set up the
// authenticator again. Nothing is stored for it: the server works it out from
// when backup codes were used and when the person last showed they can sign in
// without them (apps/web/lib/setUpAgain.ts):
//
// - The window starts at the FIRST backup code used since the last such
//   sign of life, so using more backup codes doesn't extend it.
// - It ends early when the person signs in with the authenticator or a
//   passkey (they still have the phone), sets up a new authenticator or
//   passkey, or signs in with an administrator's temporary code (that path
//   asks for setup straight away, D5).
// - When it is over, the next sign-in goes to authenticator setup first.
//
// Both clients use the wording here.

import { SET_UP_AGAIN_DAYS, SET_UP_AGAIN_REMINDER_HOURS } from "./constants";

const HOUR_MS = 60 * 60 * 1000;

export interface BackupCodeUse {
  /** Row id of the used code (the reminder is sent once per window, keyed on it). */
  id: string;
  usedAt: Date;
}

export interface SetUpAgainEvents {
  /** Backup codes used to sign in. */
  backupCodeUses: readonly BackupCodeUse[];
  /**
   * Times that end a window: authenticator or passkey sign-ins and creations,
   * temporary codes used. Missing values are skipped.
   */
  clearedAt: readonly (Date | null | undefined)[];
}

export interface SetUpAgainWindow {
  /** The backup code that started the window. */
  startedBy: string;
  startedAt: Date;
  setUpBy: Date;
  /** The days are over: set up the authenticator before going on. */
  overdue: boolean;
  /** Inside the last SET_UP_AGAIN_REMINDER_HOURS, not over yet. */
  remindNow: boolean;
}

/** The open (or overdue) window, or null when nothing is asked. */
export function setUpAgainWindow(
  events: SetUpAgainEvents,
  now: Date = new Date(),
): SetUpAgainWindow | null {
  let lastCleared = -Infinity;
  for (const at of events.clearedAt) {
    if (at && at.getTime() > lastCleared) lastCleared = at.getTime();
  }
  let start: BackupCodeUse | null = null;
  for (const use of events.backupCodeUses) {
    const t = use.usedAt.getTime();
    // A sign of life at the same moment as the backup code counts for it.
    if (t <= lastCleared) continue;
    if (!start || t < start.usedAt.getTime()) start = use;
  }
  if (!start) return null;
  const setUpBy = new Date(start.usedAt.getTime() + SET_UP_AGAIN_DAYS * 24 * HOUR_MS);
  const overdue = now.getTime() >= setUpBy.getTime();
  const remindFrom = setUpBy.getTime() - SET_UP_AGAIN_REMINDER_HOURS * HOUR_MS;
  return {
    startedBy: start.id,
    startedAt: start.usedAt,
    setUpBy,
    overdue,
    remindNow: !overdue && now.getTime() >= remindFrom,
  };
}

/**
 * GET /api/user/recovery-codes `setUpAgain`: the signed-in person signed in
 * with a backup code and hasn't set up the authenticator again yet.
 */
export interface SetUpAgainStatus {
  /** When the days to set it up end (ISO). */
  setUpBy: string;
  /** They have ended: set it up before going on. */
  overdue: boolean;
}

export function setUpAgainStatusOf(window: SetUpAgainWindow | null): SetUpAgainStatus | null {
  return window ? { setUpBy: window.setUpBy.toISOString(), overdue: window.overdue } : null;
}

/** Reads `setUpAgain` from an answer; null when missing or not understood (older servers). */
export function parseSetUpAgainStatus(value: unknown): SetUpAgainStatus | null {
  const v = value as Partial<SetUpAgainStatus> | null | undefined;
  if (!v || typeof v.setUpBy !== "string" || Number.isNaN(Date.parse(v.setUpBy))) return null;
  return { setUpBy: v.setUpBy, overdue: v.overdue === true };
}

/** "Fri, Dec 19, 2:30 PM" in the reader's time zone. */
export function formatSetUpBy(iso: string, locale?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return date.toLocaleString(locale, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

export const SET_UP_AGAIN_BUTTON = "Set up now";

/** Shown under the notice: a sign-in with the old phone also ends it. */
export const SET_UP_AGAIN_FOUND_PHONE =
  "Found your phone? Signing in with your authenticator or a passkey is enough.";

/** The banner (web) or notice (phone) after a sign-in with a backup code. */
export function setUpAgainText(
  status: SetUpAgainStatus,
  formatDate: (iso: string) => string = formatSetUpBy,
): string {
  if (status.overdue) {
    return `Set up your authenticator again to go on. The ${SET_UP_AGAIN_DAYS} days after your backup code are over.`;
  }
  return `Set up your authenticator again by ${formatDate(status.setUpBy)}.`;
}

export const SET_UP_AGAIN_REMINDER_TITLE = "Set up your authenticator again";

/** The reminder near the end (in the app, push, staff bot). No dates: the reader's time zone isn't known. */
export function setUpAgainReminderText(setUpBy: Date, now: Date = new Date()): string {
  const hours = Math.max(1, Math.ceil((setUpBy.getTime() - now.getTime()) / HOUR_MS));
  const left = hours === 1 ? "About 1 hour" : `About ${hours} hours`;
  return `${left} left to set up your authenticator app again. After that, signing in will ask you to set it up first.`;
}
