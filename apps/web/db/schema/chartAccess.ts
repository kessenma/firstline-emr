// db/schema/chartAccess.ts
//
// The record of chart access (who opened which chart, when, from where; reasons for 24-hour
// looks). Rules and wording: @firstline/shared/care-team chart-access-record.ts; writes:
// lib/patient/chartAccessRecord.ts.
//
// Append-only: a trigger (migration 0084) refuses UPDATE and DELETE, except a DELETE inside a
// transaction that set `firstline.chart_access_purge` to 'on' (the retention sweep and the demo
// reset). user_id and patient_id carry no foreign key on purpose: the record outlives a deleted
// account or patient.

import { sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { users } from "./users";
import { patients } from "./patients";

export const chartAccessLog = pgTable(
  "chart_access_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    // open | export | look | look-ended | delete (CHART_ACCESS_ACTIONS)
    action: varchar("action", { length: 16 }).notNull(),
    // web | phone (CHART_ACCESS_SOURCES)
    source: varchar("source", { length: 8 }).notNull(),
    // The reason given for a 24-hour look (or for ending one).
    reason: text("reason"),
    // When it happened (a phone open queued offline keeps the phone's time).
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    // When the server wrote it.
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
    // The phone's id for a queued open, so a resend is recorded once.
    clientEventId: varchar("client_event_id", { length: 64 }),
  },
  (t) => [
    index("chart_access_log_patient_idx").on(t.patientId, t.occurredAt),
    index("chart_access_log_user_idx").on(t.userId, t.occurredAt),
    index("chart_access_log_occurred_idx").on(t.occurredAt),
    uniqueIndex("chart_access_log_client_event_idx")
      .on(t.userId, t.clientEventId)
      .where(sql`${t.clientEventId} IS NOT NULL`),
  ],
);

export type ChartAccessLogRow = typeof chartAccessLog.$inferSelect;

// 24-hour looks (@firstline/shared/care-team chart-look.ts): a person the chart rule refuses
// may open one patient's chart until `expires_at`, with a reason. An admin may end a look early
// (`revoked_*`). Starting and ending a look are also written to chart_access_log.
export const chartAccessGrants = pgTable(
  "chart_access_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: uuid("revoked_by").references(() => users.id, { onDelete: "set null" }),
    revokeReason: text("revoke_reason"),
  },
  (t) => [
    index("chart_access_grants_patient_idx").on(t.patientId, t.expiresAt),
    index("chart_access_grants_user_idx").on(t.userId, t.expiresAt),
  ],
);

export type ChartAccessGrantRow = typeof chartAccessGrants.$inferSelect;
