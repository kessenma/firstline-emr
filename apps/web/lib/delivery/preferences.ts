// apps/web/lib/delivery/preferences.ts
// Who may be told about something outside the app, given their own settings.
//
// Pure on purpose: no database, no clock unless passed in. The loading lives in
// ./index.ts. Every out-of-app channel (Apple push today, the staff Telegram
// bot later) asks this same question, so a person's toggles and quiet hours
// mean the same thing everywhere.

import { isInQuietHours, type QuietHoursSettings } from "../quietHours";

export type NotificationCategory =
  | "internal_message"
  | "patient_message"
  | "patient_action"
  // A LIVE staff-to-staff call ringing. Gated by userSettings.notifyCalls and,
  // uniquely, exempt from quiet hours — see filterByPreferences.
  | "call"
  // The after-the-fact "you missed a call" notice. Shares the notifyCalls
  // toggle with "call" — someone who turned calls off does not want either —
  // but is NOT exempt from quiet hours: it is informational, and waking a
  // clinician at 3am to tell them they missed a call inverts the intent.
  | "missed_call"
  // Case list notices (My cases D6): put on, taken off, moved, published, calls, reminders.
  // Gated by userSettings.notifyCaseList; quiet hours apply.
  | "case_list";

/** The user_settings columns the filter reads. */
export interface DeliveryPreferences extends QuietHoursSettings {
  userId: string;
  pushNotificationsEnabled: boolean | null;
  notifyInternalMessages: boolean | null;
  notifyPatientMessages: boolean | null;
  notifyPatientActions: boolean | null;
  notifyCalls: boolean | null;
  /** Absent (an older caller) counts as on. */
  notifyCaseList?: boolean | null;
}

export type PreferenceOutcome = "send" | "quiet" | "off";

/**
 * Per user: "send", "off" (their toggles say no), or "quiet" (only quiet hours
 * say no; the staff bot can still deliver silently if the admin chose that).
 */
export function classifyByPreferences(
  userIds: string[],
  settings: DeliveryPreferences[],
  category?: NotificationCategory,
  now: Date = new Date(),
): Map<string, PreferenceOutcome> {
  const settingsMap = new Map(settings.map((s) => [s.userId, s]));
  const out = new Map<string, PreferenceOutcome>();
  for (const userId of userIds) {
    const s = settingsMap.get(userId);
    if (!s) {
      out.set(userId, "send");
      continue;
    }
    if (filterByPreferences([userId], [s], category, now).length === 1) {
      out.set(userId, "send");
    } else if (
      filterByPreferences([userId], [{ ...s, quietHoursEnabled: false }], category, now)
        .length === 1
    ) {
      out.set(userId, "quiet");
    } else {
      out.set(userId, "off");
    }
  }
  return out;
}

/**
 * The subset of `userIds` who want this notification outside the app right now.
 *
 * - No settings row: everything on, no quiet hours.
 * - The master toggle, then the category toggle, then quiet hours.
 * - Order of `userIds` is kept.
 */
export function filterByPreferences(
  userIds: string[],
  settings: DeliveryPreferences[],
  category?: NotificationCategory,
  now: Date = new Date(),
): string[] {
  const settingsMap = new Map(settings.map((s) => [s.userId, s]));
  const allowed: string[] = [];

  for (const userId of userIds) {
    const s = settingsMap.get(userId);

    // No settings record → defaults to all enabled, no quiet hours
    if (!s) {
      allowed.push(userId);
      continue;
    }

    // Master push toggle
    if (s.pushNotificationsEnabled === false) continue;

    // Per-category preference check
    if (category === "internal_message" && s.notifyInternalMessages === false) continue;
    if (category === "patient_message" && s.notifyPatientMessages === false) continue;
    if (category === "patient_action" && s.notifyPatientActions === false) continue;
    if (category === "case_list" && s.notifyCaseList === false) continue;
    if (
      (category === "call" || category === "missed_call") &&
      s.notifyCalls === false
    )
      continue;

    // Quiet hours check.
    // Live calls deliberately bypass quiet hours — a colleague ringing you is
    // urgent by definition, and a silently-dropped clinical call is worse than
    // a 2am ring. The notifyCalls toggle above is the user's explicit opt-out.
    // The caller is warned and must confirm before a quiet-hours call is placed
    // (see app/api/calls/route.ts).
    if (category !== "call" && isInQuietHours(s, now)) continue;

    allowed.push(userId);
  }

  return allowed;
}
