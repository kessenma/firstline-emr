// db/schema/staffSessions.ts
import { sql } from "drizzle-orm";
import { pgTable, uuid, varchar, integer, timestamp, index, check } from "drizzle-orm/pg-core";
import { users } from "./users";

// One row per staff sign-in: a browser, a phone, and later a command line
// (docs/features/sessions/plan.md, D1). Every session token a sign-in issues
// names its row in the `sid` claim; the code that writes and reads rows is
// apps/web/lib/sessions/.
//
// `ended_at` and `end_reason` are set once and never cleared (plan D9).
// `last_active_at` is written at most once a minute per row (plan D4, F12).
//
// Server-only: not synced to phones, not in backups (a restore starts with no
// sessions), emptied by the demo reset except for visitors still in use, and
// removed with its account.
export const staffSessions = pgTable(
  "staff_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 8 }).$type<"web" | "phone" | "cli">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }).defaultNow().notNull(),
    // Absolute end of the session.
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    // Browsers only, copied from the setting at sign-in (plan D3).
    idleMinutes: integer("idle_minutes"),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    endReason: varchar("end_reason", { length: 24 }),
    deviceLabel: varchar("device_label", { length: 80 }),
    lastIp: varchar("last_ip", { length: 45 }),
    // Phones only. The version, platform and build come from the header the app sends on its
    // requests (X-Firstline-App, @firstline/shared/version); builds from before the header
    // leave them empty (PRG10, the admin's Phone Builds list).
    appVersion: varchar("app_version", { length: 50 }),
    appPlatform: varchar("app_platform", { length: 8 }).$type<"ios" | "android">(),
    appBuild: integer("app_build"),
    // Phones only: the data shape number the app stated at sign-in.
    dataShape: integer("data_shape"),
  },
  (table) => ({
    openByUserIdx: index("staff_sessions_open_user_id_idx")
      .on(table.userId)
      .where(sql`${table.endedAt} is null`),
    appPlatformCheck: check(
      "staff_sessions_app_platform_check",
      sql`${table.appPlatform} in ('ios', 'android')`,
    ),
  }),
);

export type StaffSessionRow = typeof staffSessions.$inferSelect;
