// db/schema/staffSessions.ts
import { sql } from "drizzle-orm";
import { pgTable, uuid, varchar, integer, timestamp, index } from "drizzle-orm/pg-core";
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
    // Phones only, as the app states them at sign-in.
    appVersion: varchar("app_version", { length: 50 }),
    dataShape: integer("data_shape"),
  },
  (table) => ({
    openByUserIdx: index("staff_sessions_open_user_id_idx")
      .on(table.userId)
      .where(sql`${table.endedAt} is null`),
  }),
);

export type StaffSessionRow = typeof staffSessions.$inferSelect;
