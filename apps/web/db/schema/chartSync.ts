// db/schema/chartSync.ts
//
// Which charts each phone holds (sync rules: apps/powersync-server/config/sync-rules.yaml;
// plan: docs/features/chart-access-sync.md). Both tables are written ONLY by the database
// functions in db/migrations/chart_sync_scope.sql, from triggers on users, admins, patients,
// patient_care_team and chart_access_grants, so every write path keeps them current. The app
// never writes them; it may call chart_access_sweep() (lib/patient/chartSyncSweep.ts) to end
// 24-hour looks whose time is up.
//
// The rule is the chart rule (evaluateChartAccess in @firstline/shared/care-team): approved
// admins and every approved account type except Doctor get every chart (`sync_scope.scope` =
// 'all'); an approved Doctor gets one row in `patient_access` per chart they may open (care
// team, specialty, a running 24-hour look) and `scope` = 'chart'. Accounts not approved get
// neither.

import { index, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { users } from "./users";
import { patients } from "./patients";

export const syncScope = pgTable("sync_scope", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  // 'all' | 'chart'
  scope: varchar("scope", { length: 8 }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const patientAccess = pgTable(
  "patient_access",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    // 'care_team' | 'specialty' | 'look' (the strongest one when several apply)
    reason: varchar("reason", { length: 16 }).notNull(),
    // Set only when a 24-hour look is the reason: when it ends.
    lookUntil: timestamp("look_until", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("patient_access_user_patient_idx").on(t.userId, t.patientId),
    index("patient_access_patient_idx").on(t.patientId),
    index("patient_access_look_until_idx").on(t.lookUntil),
  ],
);

export type PatientAccessRow = typeof patientAccess.$inferSelect;
export type SyncScopeRow = typeof syncScope.$inferSelect;
