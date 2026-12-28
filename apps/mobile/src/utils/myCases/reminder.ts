// Docs: https://docs.firstline.care/clinicians/mobile-app/
// apps/mobile/src/utils/myCases/reminder.ts
// The 5-minute draft reminder on the phone (D10): when the app goes to the background with a
// planner's unpublished changes made on this phone, one local notification 5 minutes later;
// cancelled when the app comes back or the list is published. Never more than once per editing
// session (a reminder that was cancelled before it showed doesn't count), and never a prompt
// loop: the permission is asked once, the first time a planner edits a draft, and a "no" (or a
// phone that was never asked, such as a demo phone) just means no notification: the Draft banner
// on the Theatre list stays the reminder.
// Pure: no React Native imports.

export const DRAFT_REMINDER_MINUTES = 5;
export const DRAFT_REMINDER_ID = 'my-cases-draft-reminder';

export type NotificationPermission = 'granted' | 'denied' | 'not_asked' | 'unknown';

export interface EditedDraft {
  scopeKey: string;
  missionId: string | null;
  day: string;
}

export interface ReminderSession {
  /** The draft edited on this phone since the last publish: mission key and day. */
  edited: EditedDraft | null;
  /** When the scheduled reminder shows (ms), while one is waiting. */
  scheduledAt: number | null;
  /** The reminder showed in this editing session. */
  delivered: boolean;
}

export const NO_SESSION: ReminderSession = { edited: null, scheduledAt: null, delivered: false };

/** After a local draft edit: the session remembers the draft (a new session after a publish). */
export function afterEdit(s: ReminderSession, draft: EditedDraft): ReminderSession {
  return { ...s, edited: draft };
}

export type BackgroundDecision =
  | ({ kind: 'schedule'; at: number } & EditedDraft)
  | { kind: 'nothing'; why: 'no_edit' | 'published' | 'already_reminded' | 'waiting' | 'no_permission' };

/**
 * When the app goes to the background. `unpublishedChanges` is the draft's change count as
 * stored on the phone now (0 once published or discarded).
 */
export function onBackground(
  s: ReminderSession,
  input: { now: number; unpublishedChanges: number; permission: NotificationPermission },
): BackgroundDecision {
  if (!s.edited) return { kind: 'nothing', why: 'no_edit' };
  if (input.unpublishedChanges <= 0) return { kind: 'nothing', why: 'published' };
  if (s.delivered) return { kind: 'nothing', why: 'already_reminded' };
  if (s.scheduledAt !== null) return { kind: 'nothing', why: 'waiting' };
  if (input.permission !== 'granted') return { kind: 'nothing', why: 'no_permission' };
  return { kind: 'schedule', at: input.now + DRAFT_REMINDER_MINUTES * 60_000, ...s.edited };
}

export const afterScheduled = (s: ReminderSession, at: number): ReminderSession => ({ ...s, scheduledAt: at });

/**
 * When the app comes back: a waiting reminder is cancelled. If its time had passed, it showed,
 * and the session reminds no more.
 */
export function onForeground(s: ReminderSession, now: number): { session: ReminderSession; cancel: boolean } {
  if (s.scheduledAt === null) return { session: s, cancel: false };
  return { session: { ...s, scheduledAt: null, delivered: s.delivered || now >= s.scheduledAt }, cancel: true };
}

/** Ask for permission only the first time a planner edits a draft, and only if never asked. */
export function shouldAskPermission(input: { askedBefore: boolean; permission: NotificationPermission; isDemo: boolean }): boolean {
  if (input.isDemo) return false;
  if (input.askedBefore) return false;
  return input.permission === 'not_asked';
}

/** The reminder's words (no patient is named). */
export function reminderText(dayWord: string): { title: string; body: string } {
  return {
    title: 'List not published',
    body: `Your list for ${dayWord} isn't published yet. Open the Theatre list to publish it.`,
  };
}
