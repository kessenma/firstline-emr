// apps/web/lib/userSettingsFields.ts
//
// The preference fields a person may change with PATCH /api/user-settings/{id}.
// The route writes these and nothing else from the request: a field that is not
// on this list is left out, whatever the client sent. A column added to
// `user_settings` is not writable through the route until it is named here
// (userSettingsFields.test.ts fails until it is listed on one side or the other).

import type { NewUserSettings } from "@/db/schema/userSettings";

export const USER_SETTINGS_FIELDS = [
  // Where the person was, and how the app looks
  "lastView",
  "lastViewSavedAt",
  "lastViewSessionId",
  "themeMode",
  "unitSystem",
  // How numbers, dates and times are shown (docs/features/languages README D21)
  // (the time format is main's timeFormat, below)
  "numberFormat",
  "dateFormat",
  // Notifications
  "pushNotificationsEnabled",
  "notifyInternalMessages",
  "notifyPatientMessages",
  "notifyPatientActions",
  "notifyCalls",
  "notifyCaseList",
  // What the app opens on (My cases D14): 'dashboard' or 'my_cases' (START_SCREENS); clients
  // read any other stored value as 'dashboard' (startScreenOf in @firstline/shared/my-cases).
  "startScreen",
  // How times show (My cases round 2, Q33): 'auto' | '12h' | '24h', the zone ('mission' |
  // 'device' | 'home') and the home zone's IANA name; the route checks them
  // (validateTimeDisplayPatch in @firstline/shared/my-cases).
  "timeFormat",
  "timeZoneMode",
  "homeTimeZone",
  // Quiet hours
  "quietHoursEnabled",
  "quietHoursStart",
  "quietHoursEnd",
  "quietHoursTimezone",
  // Phone
  "mediaCacheEnabled",
  "mediaCacheWifiOnly",
  "dataSyncWifiOnly",
  "translationModelWifiOnly",
  "voiceSensitivity",
  "callTranscriptionMode",
  "patientChartView",
  // The What's new lines read on the web (whats-new-in-the-apps.md W6, W11): null or a list of
  // line keys, checked by the route (seenFromRequest in lib/whatsNew/view.ts) and stored as text.
  "whatsNewSeen",
] as const;

export type UserSettingsField = (typeof USER_SETTINGS_FIELDS)[number];

/** The listed fields as columns of `user_settings` (a name that is no column does not compile). */
export type UserSettingsPreferences = Partial<Pick<NewUserSettings, UserSettingsField>>;

/** The listed preference fields of what a client sent, and nothing else. */
export function preferenceFieldsOf(sent: unknown): UserSettingsPreferences {
  const out: Record<string, unknown> = {};
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return out;
  for (const field of USER_SETTINGS_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(sent, field)) {
      out[field] = (sent as Record<string, unknown>)[field];
    }
  }
  return out as UserSettingsPreferences;
}
