// db/schema/patientListItems.ts
// Problems, surgeries, family history, allergies and medicines: one row each, optionally coded
// (OpenEMR compatibility plan, D2). The old free-text columns on `patients` are kept as
// summaries of these rows until the phone app reads the rows (D5).
import {
  pgTable,
  uuid,
  varchar,
  text,
  date,
  timestamp,
  index,
  pgEnum,
} from "drizzle-orm/pg-core";
import { patients } from "./patients";
import { users } from "./users";
import { demoSpace } from "./demoSpace";

export const listItemKindEnum = pgEnum("list_item_kind", [
  "problem",
  "surgery",
  "family_history",
  "allergy",
  "medication",
]);

export const listItemStatusEnum = pgEnum("list_item_status", [
  "active",
  "inactive",
  "entered_in_error",
]);

export const listItemSourceEnum = pgEnum("list_item_source", [
  "clinician",
  "patient",
  "legacy_text",
  "legacy_app",
  "import",
]);

export const patientListItems = pgTable(
  "patient_list_items",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    kind: listItemKindEnum("kind").notNull(),
    // What the person typed. Always kept.
    text: text("text").notNull(),
    // Optional code. `code_system` is a FHIR system URI.
    codeSystem: text("code_system"),
    code: varchar("code", { length: 64 }),
    codeDisplay: text("code_display"),
    status: listItemStatusEnum("status").default("active").notNull(),
    // Onset / done / started, and resolved / stopped.
    startDate: date("start_date", { mode: "string" }),
    endDate: date("end_date", { mode: "string" }),
    // Allergies only.
    reaction: varchar("reaction", { length: 255 }),
    severity: varchar("severity", { length: 16 }),
    // Medicines only.
    doseText: varchar("dose_text", { length: 255 }),
    // Family history only.
    relation: varchar("relation", { length: 255 }),
    note: text("note"),
    source: listItemSourceEnum("source").default("clinician").notNull(),
    recordedById: uuid("recorded_by_id").references(() => users.id, { onDelete: "set null" }),
    // Name snapshot; imported authors live here.
    recordedByName: text("recorded_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("patient_list_items_patient_kind_idx").on(table.patientId, table.kind),
    index("patient_list_items_updated_at_idx").on(table.updatedAt),
  ],
);

export type PatientListItem = typeof patientListItems.$inferSelect;
export type NewPatientListItem = typeof patientListItems.$inferInsert;
