// db/schema/chartChanges.ts
//
// The chart change record (D13): one row per change to a patient's details or to one of their
// list items, by staff (web or phone), the patient (portal), the system or an import. Written
// inside the shared write helpers (Phase 8), read by the chart's History.
//
// Append-only: a trigger (db/migrations/patient_portal.sql) refuses an UPDATE that changes
// anything. Two updates pass because they change nothing recorded: one that writes the same
// values (a restore of rows already here), and the foreign key clearing `actor_user_id` when the
// account is deleted (`actor_name` keeps the name). DELETE stays possible: the patient cascade
// and the demo reset.

import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import type {
  ChartChangeAction,
  ChartChangeActor,
  ChartChangeTarget,
  ChartChangeVia,
  ChartFieldChange,
} from "@firstline/shared/patient-portal";
import { users } from "./users";
import { patients } from "./patients";

export const chartChanges = pgTable(
  "chart_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
    actor: varchar("actor", { length: 16 }).$type<ChartChangeActor>().notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    // The actor's name as it was (kept when the account goes).
    actorName: text("actor_name"),
    via: varchar("via", { length: 16 }).$type<ChartChangeVia>().notNull(),
    target: varchar("target", { length: 16 }).$type<ChartChangeTarget>().notNull(),
    // The list item for target 'list_item'; null for the patient's own details.
    targetId: uuid("target_id"),
    itemKind: varchar("item_kind", { length: 32 }),
    action: varchar("action", { length: 16 }).$type<ChartChangeAction>().notNull(),
    changes: jsonb("changes").$type<ChartFieldChange[]>().notNull().default(sql`'[]'::jsonb`),
  },
  (t) => [
    index("chart_changes_patient_idx").on(t.patientId, t.occurredAt),
    index("chart_changes_target_idx").on(t.targetId),
  ],
);

export type ChartChangeDbRow = typeof chartChanges.$inferSelect;
export type NewChartChangeDbRow = typeof chartChanges.$inferInsert;
