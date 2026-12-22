// db/schema/encounters.ts
// Visits and their measurements as rows (OpenEMR compatibility Phase 4, D14), and one row per
// prescribed drug (D15). Replaces the old `visits` table (one column per lab, no codes or units).
// Value lists match @firstline/shared/visits (checked in shared-types.contract.ts).
import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  numeric,
  jsonb,
  boolean,
  timestamp,
  index,
  uniqueIndex,
  pgEnum,
} from "drizzle-orm/pg-core";
import type { ObservationComponent } from "@firstline/shared/visits";
import { patients, rxOrders } from "./patients";
import { users } from "./users";
import { missions } from "./missions";
import { videoCallSessions } from "./videoCallSessions";
import { demoSpace } from "./demoSpace";

/** FHIR v3 ActCode: in person, video, home, field. */
export const encounterClassEnum = pgEnum("encounter_class", ["AMB", "VR", "HH", "FLD"]);

export const encounterStatusEnum = pgEnum("encounter_status", [
  "planned",
  "in_progress",
  "finished",
  "cancelled",
  "entered_in_error",
]);

export const encounterSourceEnum = pgEnum("encounter_source", [
  "clinician",
  "video_call",
  "import",
  "legacy_visits",
]);

export const observationCategoryEnum = pgEnum("observation_category", [
  "vital_signs",
  "laboratory",
]);

export const observationStatusEnum = pgEnum("observation_status", [
  "final",
  "amended",
  "entered_in_error",
]);

export const observationSourceEnum = pgEnum("observation_source", [
  "clinician",
  "import",
  "legacy_visits",
]);

export const patientEncounters = pgTable(
  "patient_encounters",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    class: encounterClassEnum("class").notNull(),
    status: encounterStatusEnum("status").notNull(),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }),
    reasonText: text("reason_text"),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "set null" }),
    // One visit per call. Calls aren't in backups, so a restored visit may lose this (Q83).
    videoCallSessionId: uuid("video_call_session_id")
      .unique()
      .references(() => videoCallSessions.id, { onDelete: "set null" }),
    source: encounterSourceEnum("source").default("clinician").notNull(),
    recordedById: uuid("recorded_by_id").references(() => users.id, { onDelete: "set null" }),
    // Name snapshot; imported authors live here.
    recordedByName: text("recorded_by_name"),
    note: text("note"),
    // Removal (entered_in_error) for undo within RESTORE_WINDOW_MINUTES (Q95): when, by whom,
    // and the status the visit had, so a restore puts it back as it was.
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedById: uuid("removed_by_id").references(() => users.id, { onDelete: "set null" }),
    removedFromStatus: encounterStatusEnum("removed_from_status"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("patient_encounters_patient_start_idx").on(table.patientId, table.startAt),
    index("patient_encounters_updated_at_idx").on(table.updatedAt),
  ],
);

export const patientObservations = pgTable(
  "patient_observations",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    // Null only for imported lab results that came without a visit.
    encounterId: uuid("encounter_id").references(() => patientEncounters.id, {
      onDelete: "cascade",
    }),
    category: observationCategoryEnum("category").notNull(),
    // Optional code. `code_system` is a FHIR system URI (LOINC: http://loinc.org).
    codeSystem: text("code_system"),
    code: varchar("code", { length: 64 }),
    codeDisplay: text("code_display"),
    // The label as shown. Always set.
    text: text("text").notNull(),
    valueNum: numeric("value_num", { mode: "number" }),
    // UCUM code as entered (Cel, [degF], kg, [lb_av], …).
    unit: varchar("unit", { length: 32 }),
    // Qualitative results: type and screen, COVID, urinalysis.
    valueText: text("value_text"),
    // Readings with parts: blood pressure as [{code, value, unit}] (D14).
    components: jsonb("components").$type<ObservationComponent[]>(),
    referenceRangeText: text("reference_range_text"),
    effectiveAt: timestamp("effective_at", { withTimezone: true }).notNull(),
    status: observationStatusEnum("status").default("final").notNull(),
    note: text("note"),
    source: observationSourceEnum("source").default("clinician").notNull(),
    recordedById: uuid("recorded_by_id").references(() => users.id, { onDelete: "set null" }),
    recordedByName: text("recorded_by_name"),
    // Removal (Q95): when, by whom, the status it had, and whether it went with its visit (only
    // those come back when the visit is restored; ones removed on their own stay removed).
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedById: uuid("removed_by_id").references(() => users.id, { onDelete: "set null" }),
    removedFromStatus: observationStatusEnum("removed_from_status"),
    removedWithVisit: boolean("removed_with_visit").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("patient_observations_patient_category_effective_idx").on(
      table.patientId,
      table.category,
      table.effectiveAt,
    ),
    index("patient_observations_encounter_idx").on(table.encounterId),
    index("patient_observations_updated_at_idx").on(table.updatedAt),
  ],
);

/**
 * One row per drug of a prescription, rewritten from `rx_orders.prescriptions` in the same
 * transaction by `writeRxItems` (lib/rx/items.ts), its only writer. Server-only (Q71): the
 * patient link, pharmacy page and phones keep reading the JSON. No status column: it comes from
 * the order (cancelled, completed, else active). No id default: ids are `rxItemId(order, index)`,
 * the ids exported files already used.
 */
export const rxOrderItems = pgTable(
  "rx_order_items",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey(),
    rxOrderId: uuid("rx_order_id")
      .references(() => rxOrders.id, { onDelete: "cascade" })
      .notNull(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    position: integer("position").notNull(),
    medicationText: text("medication_text").notNull(),
    codeSystem: text("code_system"),
    code: varchar("code", { length: 64 }),
    codeDisplay: text("code_display"),
    dosage: text("dosage"),
    frequency: text("frequency"),
    diagnosisText: text("diagnosis_text"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("rx_order_items_order_position_idx").on(table.rxOrderId, table.position),
    index("rx_order_items_patient_idx").on(table.patientId),
    // Automatic sending's scan of changed patients (OpenEMR plan, Phase 6).
    index("rx_order_items_updated_at_idx").on(table.updatedAt),
  ],
);

export type PatientEncounter = typeof patientEncounters.$inferSelect;
export type NewPatientEncounter = typeof patientEncounters.$inferInsert;
export type PatientObservation = typeof patientObservations.$inferSelect;
export type NewPatientObservation = typeof patientObservations.$inferInsert;
export type RxOrderItem = typeof rxOrderItems.$inferSelect;
export type NewRxOrderItem = typeof rxOrderItems.$inferInsert;
