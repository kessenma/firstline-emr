// db/schema/userSettings.ts
import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  boolean,
  index,
} from "drizzle-orm/pg-core";
import { users } from "./users";
import { demoSpace } from "./demoSpace";

// User Settings table
export const userSettings = pgTable(
  "user_settings",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" })
      .unique(), // One settings record per user

    // NOTE: this table holds *preferences only*. Identity and professional
    // fields — name, email, accountType, countries, languages, doctorSpecialty
    // — live on `users`, which is the single source of truth. They used to be
    // mirrored here and drifted: the session read them from this row while the
    // user directory and PowerSync read them from `users`, and several write
    // paths only updated one side. Do not reintroduce mirrors here.

    // UI preferences
    lastView: varchar("last_view", { length: 500 }).default("/"),
    lastViewSavedAt: varchar("last_view_saved_at", { length: 255 }),
    lastViewSessionId: varchar("last_view_session_id", { length: 255 }),
    saveLastPage: boolean("save_last_page").default(false),
    themeMode: varchar("theme_mode", { length: 20 }).default("system"),
    // Units heights, weights and temperatures are shown and first typed in: 'metric' (kg, cm,
    // °C) or 'us' (lb, ft/in, °F). Values stay stored as entered (Q74; packages/shared
    // visits/units.ts).
    unitSystem: varchar("unit_system", { length: 10 }).default("metric").notNull(),
    // How clinical numbers, dates and times are shown to this person (docs/features/languages
    // README D21; @firstline/shared/i18n formats.ts). Shown only: stored values and typing
    // are never changed by them. number: 'point' 1.5 | 'comma' 1,5 | 'arabic' ١٫٥;
    // date: 'month' 4 Mar 2026 | 'dmy' 04.03.2026 | 'mdy' 03/04/2026 | 'iso' 2026-03-04;
    // the clock is main's time_format below ('auto' | '12h' | '24h'; 'auto' reads as '24h' here).
    numberFormat: varchar("number_format", { length: 10 }).default("point").notNull(),
    dateFormat: varchar("date_format", { length: 10 }).default("month").notNull(),

    // Notification preferences
    pushNotificationsEnabled: boolean("push_notifications_enabled").default(
      true,
    ),
    notifyInternalMessages: boolean("notify_internal_messages").default(true),
    notifyPatientMessages: boolean("notify_patient_messages").default(true),
    notifyPatientActions: boolean("notify_patient_actions").default(true),
    // Incoming staff-to-staff calls. A hard opt-out: unlike the categories
    // above, a caller cannot override it. See lib/quietHours.ts for how this
    // interacts with quiet hours (live calls deliberately bypass them).
    notifyCalls: boolean("notify_calls").default(true),
    // Case list notices (My cases D6): put on, taken off, moved, published, calls, reminders.
    // Quiet hours apply as for every category.
    notifyCaseList: boolean("notify_case_list").default(true),

    // What the app opens on (My cases D14): 'dashboard' (the patient list) or 'my_cases'.
    startScreen: varchar("start_screen", { length: 16 }).default("dashboard").notNull(),

    // How times show (My cases round 2, Q33): 'auto' | '12h' | '24h', and which zone
    // ('mission' | 'device' | 'home', with the home zone's IANA name).
    timeFormat: varchar("time_format", { length: 8 }).default("auto").notNull(),
    timeZoneMode: varchar("time_zone_mode", { length: 8 }).default("mission").notNull(),
    homeTimeZone: varchar("home_time_zone", { length: 64 }),

    // Quiet hours
    quietHoursEnabled: boolean("quiet_hours_enabled").default(false),
    quietHoursStart: varchar("quiet_hours_start", { length: 10 }), // "22:00"
    quietHoursEnd: varchar("quiet_hours_end", { length: 10 }), // "07:00"
    quietHoursTimezone: varchar("quiet_hours_timezone", { length: 100 }), // IANA timezone

    // Mobile preferences
    mediaCacheEnabled: boolean("media_cache_enabled").default(true),
    mediaCacheWifiOnly: boolean("media_cache_wifi_only").default(true),
    dataSyncWifiOnly: boolean("data_sync_wifi_only").default(false),
    translationModelWifiOnly: boolean("translation_model_wifi_only").default(
      true,
    ),
    voiceSensitivity: varchar("voice_sensitivity", { length: 20 }).default(
      "adaptive",
    ),

    // On-device transcription of patient video calls.
    //   'off'       — never record or transcribe (default)
    //   'post_call' — record the call, transcribe after hanging up
    //   'live'      — transcribe during the call, show captions
    // Opt-in on purpose: this is the clinician consenting to their own side.
    // The patient consents separately, per call, before joining. Both are
    // required — see apps/web/components/patient-chart/videocall.
    callTranscriptionMode: varchar("call_transcription_mode", {
      length: 16,
    }).default("off"),

    // When this admin closed the one-time reminder to add the code list notices to the
    // organization's own staff terms (Q107, Q124: once per account, on every device). Web only:
    // not in the phones' sync rules.
    codeListNoticesDismissedAt: timestamp("code_list_notices_dismissed_at", { withTimezone: true }),

    // The What's new lines this person has read on the web: a JSON array of line keys
    // (@firstline/shared/whatsNew lineKey; whats-new-in-the-apps.md W6, W11). Null: never
    // opened the page. Web only: not in the phones' sync rules.
    whatsNewSeen: text("whats_new_seen"),

    // Mobile UI preferences
    patientChartView: varchar("patient_chart_view", { length: 30 }).default(
      "tabs",
    ),

    // Timestamps
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("user_settings_user_id_idx").on(table.userId),
  }),
);

// Types for TypeScript
export type UserSettings = typeof userSettings.$inferSelect;
export type NewUserSettings = typeof userSettings.$inferInsert;
