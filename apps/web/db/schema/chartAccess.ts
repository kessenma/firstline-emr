// db/schema/chartAccess.ts
//
// The record of chart access (who opened which chart, when, from where; reasons for 24-hour
// looks). Rules and wording: @firstline/shared/care-team chart-access-record.ts; writes:
// lib/patient/chartAccessRecord.ts.
//
// Append-only: a trigger (migration 0083) refuses UPDATE and DELETE, except a DELETE inside a
// transaction that set `firstline.chart_access_purge` to 'on' (the retention sweep and the demo
// reset). user_id and patient_id carry no foreign key on purpose: the record outlives a deleted
// account or patient.

import { sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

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
