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
  "numberFormat",
  "dateFormat",
  "timeFormat",
  // Notifications
  "pushNotificationsEnabled",
  "notifyInternalMessages",
  "notifyPatientMessages",
  "notifyPatientActions",
  "notifyCalls",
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
