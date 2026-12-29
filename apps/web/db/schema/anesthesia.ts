// db/schema/anesthesia.ts
// The anesthesia record (docs/features/anesthesia/contract.md) and the beta feature switches
// (plan D21). Value lists and row shapes match @firstline/shared/anesthesia (checked in
// shared-types.contract.ts).
//
// Ids of cases and entries are made on the device that charts (no default here), so an upload
// can be sent twice and a phone can chart with no network.
//
// Nothing in these tables is ever deleted by a route. An entry is stored once; a correction is a
// new row whose `replaces` points at the old one, and the old one is marked `entered_in_error`
// with who struck it and when (plan D8). Rows go only with their patient (patient delete,
// demo reset, a destructive restore).
import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  smallint,
  numeric,
  boolean,
  jsonb,
  timestamp,
  date,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  CaseKind,
  CaseStaffRole,
  FluidKind,
  LimitTableId,
  Monitors,
  OwnRowDraft,
  PauseKey,
  ProviderType,
  ReminderKey,
  ShortCaseKind,
  StepKind,
} from "@firstline/shared/anesthesia";
import { patients } from "./patients";
import { patientEncounters } from "./encounters";
import { missions } from "./missions";
import { users } from "./users";
import { demoSpace } from "./demoSpace";

// ── Beta features (plan D21) ───────────────────────────────────────────────────────────────

/**
 * One row per beta feature an admin has ever switched (key: BETA_FEATURES in
 * @firstline/shared/beta-features). No row means off. Clients learn what is on from
 * GET /api/org/profile; this table is not synced to phones.
 */
export const orgFeatureFlags = pgTable("org_feature_flags", {
  key: varchar("key", { length: 64 }).primaryKey(),
  enabled: boolean("enabled").default(false).notNull(),
  // Who last switched it, and when. The name is a snapshot: it stays when the account goes.
  changedById: uuid("changed_by_id").references(() => users.id, { onDelete: "set null" }),
  changedByName: text("changed_by_name"),
  changedAt: timestamp("changed_at", { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ── The case ───────────────────────────────────────────────────────────────────────────────

export const caseStaffingModeEnum = pgEnum("case_staffing_mode", [
  "provider",
  "surgeon_led",
  "local_only",
]);

export const surgicalCaseStatusEnum = pgEnum("surgical_case_status", [
  "planned",
  "running",
  "recovery",
  "signed",
]);

/** As visits and readings: `final` counts, `entered_in_error` is struck through and kept. */
export const caseEntryStatusEnum = pgEnum("case_entry_status", ["final", "entered_in_error"]);

/** One operation on one patient (plan D1). */
export const surgicalCases = pgTable(
  "surgical_cases",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    // The visit the operation belongs to, when the client chose one. The server never makes a
    // visit for a case: visits show on the Visits screens and are sent to OpenEMR.
    encounterId: uuid("encounter_id").references(() => patientEncounters.id, {
      onDelete: "set null",
    }),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "set null" }),
    hospital: varchar("hospital", { length: 255 }),
    operation: text("operation").notNull(),
    // Null on a case planned on the case list (docs/features/my-cases/contract.md) until it
    // starts; the anesthesia routes still require it on POST /api/anesthesia/cases.
    staffingMode: caseStaffingModeEnum("staffing_mode"),
    technique: text("technique").default("").notNull(),
    templateKey: varchar("template_key", { length: 64 }).default("").notNull(),
    // { <monitor>: { inUse, reason } } (plan D7). Null like staffing_mode on a planned case.
    monitors: jsonb("monitors").$type<Monitors>(),
    // Steps the person chose to skip, so NEXT moves on. Not entries on the record.
    skippedSteps: jsonb("skipped_steps").$type<StepKind[]>().default([]).notNull(),
    // Surgeon-led with the operating surgeon named as the watcher (plan Q4).
    noSeparateWatcher: boolean("no_separate_watcher").default(false).notNull(),
    status: surgicalCaseStatusEnum("status").default("running").notNull(),
    // Who is charting now, and on which device (plan D2). A handover or take-over changes
    // them and the server writes an event; all null until someone charts.
    chartingUserId: uuid("charting_user_id").references(() => users.id, { onDelete: "set null" }),
    chartingUserName: text("charting_user_name"),
    chartingDeviceId: varchar("charting_device_id", { length: 128 }),
    chartingSince: timestamp("charting_since", { withTimezone: true }),
    // When the case was made on the device, by whom (name snapshot) and where.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdByName: text("created_by_name").notNull(),
    deviceId: varchar("device_id", { length: 128 }).notNull(),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    signedById: uuid("signed_by_id").references(() => users.id, { onDelete: "set null" }),
    signedByName: text("signed_by_name"),
    receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    // The plan (My cases, docs/features/my-cases/contract.md): the day in mission time, room,
    // order, minutes, standby, confirmation on arrival (D17) and cancellation. The case's
    // people are in case_assignments (db/schema/myCases.ts).
    plannedOn: date("planned_on", { mode: "string" }),
    room: varchar("room", { length: 64 }),
    listPosition: integer("list_position"),
    plannedMinutes: integer("planned_minutes"),
    standby: boolean("standby").default(false).notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    confirmedById: uuid("confirmed_by_id").references(() => users.id, { onDelete: "set null" }),
    confirmedByName: text("confirmed_by_name"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledById: uuid("cancelled_by_id").references(() => users.id, { onDelete: "set null" }),
    cancelledByName: text("cancelled_by_name"),
    cancelReason: text("cancel_reason"),
    // The last live change of the plan or its people (the publish conflict check reads it).
    planChangedAt: timestamp("plan_changed_at", { withTimezone: true }),
    planChangedByName: text("plan_changed_by_name"),
    // My cases round 2 (Q38): when the case started and ended, for durations. Set once.
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    // Round 2 (docs/features/anesthesia/round-2/contract.md): an operation, as every case was
    // before, or a short case (anesthesia work outside an operation). Text, with the values in
    // @firstline/shared/anesthesia shortCase.ts. Set when the case is made, never changed.
    kind: varchar("kind", { length: 16 }).$type<CaseKind>().default("operation").notNull(),
    // Only on a short case: what it was for (a draft list, SHORT_CASE_KINDS).
    shortKind: varchar("short_kind", { length: 32 }).$type<ShortCaseKind>(),
  },
  (table) => [
    index("surgical_cases_patient_created_idx").on(table.patientId, table.createdAt),
    index("surgical_cases_status_idx").on(table.status),
    index("surgical_cases_mission_day_idx").on(table.missionId, table.plannedOn),
  ],
);

/**
 * What every charted entry carries (plan D8): when it happened, when it was typed, when the
 * server got it, who charted it (account and a name snapshot), on which device, whether it was
 * struck, what it corrects, and whether it was added after the case was signed.
 * Exported for the round 2 entry tables (anesthesiaRound2.ts).
 */
export const entryColumns = () => ({
  id: uuid("id").primaryKey(),
  caseId: uuid("case_id")
    .references(() => surgicalCases.id, { onDelete: "cascade" })
    .notNull(),
  // Filled by the server from the case.
  patientId: uuid("patient_id")
    .references(() => patients.id, { onDelete: "cascade" })
    .notNull(),
  happenedAt: timestamp("happened_at", { withTimezone: true }).notNull(),
  enteredAt: timestamp("entered_at", { withTimezone: true }).notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
  authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
  authorName: text("author_name").notNull(),
  deviceId: varchar("device_id", { length: 128 }).notNull(),
  // The signed-in account that sent the row, when it is not the author.
  uploadedById: uuid("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
  status: caseEntryStatusEnum("status").default("final").notNull(),
  struckAt: timestamp("struck_at", { withTimezone: true }),
  struckById: uuid("struck_by_id").references(() => users.id, { onDelete: "set null" }),
  struckByName: text("struck_by_name"),
  // The entry of the same table and case this one corrects. No foreign key: the corrected
  // entry may not have reached the server.
  replaces: uuid("replaces"),
  addendum: boolean("addendum").default(false).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Who is on the case, from when until when. A handover closes one row and opens the next. */
export const caseStaff = pgTable(
  "case_staff",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey(),
    caseId: uuid("case_id")
      .references(() => surgicalCases.id, { onDelete: "cascade" })
      .notNull(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    // An account, or null for a typed name (a watcher without an account).
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    role: varchar("role", { length: 32 }).$type<CaseStaffRole>().notNull(),
    providerType: varchar("provider_type", { length: 32 }).$type<ProviderType>(),
    fromAt: timestamp("from_at", { withTimezone: true }).notNull(),
    untilAt: timestamp("until_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    authorName: text("author_name").notNull(),
    deviceId: varchar("device_id", { length: 128 }).notNull(),
    uploadedById: uuid("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
    status: caseEntryStatusEnum("status").default("final").notNull(),
    struckAt: timestamp("struck_at", { withTimezone: true }),
    struckById: uuid("struck_by_id").references(() => users.id, { onDelete: "set null" }),
    struckByName: text("struck_by_name"),
    receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("case_staff_case_idx").on(table.caseId)],
);

/** Steps, notes and "Call for help", and the charting events the server writes (plan D2). */
export const caseEvents = pgTable(
  "case_events",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    ...entryColumns(),
    // A step, `note`, `help_called`, `charting_handover` or `charting_taken_over`. Text, so a
    // newer app's kind is stored rather than refused.
    kind: varchar("kind", { length: 40 }).notNull(),
    detail: text("detail"),
  },
  (table) => [
    index("case_events_case_happened_idx").on(table.caseId, table.happenedAt),
    uniqueIndex("case_events_replaces_idx").on(table.replaces).where(sql`${table.replaces} IS NOT NULL`),
  ],
);

/** A dose that was given. Stored as typed: no conversion, no link to prescriptions. */
export const caseDoses = pgTable(
  "case_doses",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    ...entryColumns(),
    // As shown: a list name or free text.
    drug: text("drug").notNull(),
    // Key in the drug list, when it came from there.
    drugKey: varchar("drug_key", { length: 64 }),
    // As typed ("0.5%", "50 mg/ml"). Never parsed.
    strength: text("strength"),
    dose: numeric("dose", { mode: "number" }).notNull(),
    // As typed. Never converted.
    unit: varchar("unit", { length: 32 }).notNull(),
    route: varchar("route", { length: 64 }),
    // Surgeon-led: who called the dose out, and that the watcher read it back.
    calledOutBy: text("called_out_by"),
    readBack: boolean("read_back").default(false).notNull(),
    // A local anesthetic given with epinephrine (the client's limit check uses that limit).
    withEpinephrine: boolean("with_epinephrine").default(false).notNull(),
    // Set when the dose was entered as a volume and a strength.
    volumeMl: numeric("volume_ml", { mode: "number" }),
    mgPerMl: numeric("mg_per_ml", { mode: "number" }),
  },
  (table) => [
    index("case_doses_case_happened_idx").on(table.caseId, table.happenedAt),
    uniqueIndex("case_doses_replaces_idx").on(table.replaces).where(sql`${table.replaces} IS NOT NULL`),
  ],
);

/** Fluid in, blood product, blood loss, urine. */
export const caseFluids = pgTable(
  "case_fluids",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    ...entryColumns(),
    kind: varchar("kind", { length: 32 }).$type<FluidKind>().notNull(),
    label: text("label"),
    volumeMl: numeric("volume_ml", { mode: "number" }).notNull(),
  },
  (table) => [
    index("case_fluids_case_happened_idx").on(table.caseId, table.happenedAt),
    uniqueIndex("case_fluids_replaces_idx").on(table.replaces).where(sql`${table.replaces} IS NOT NULL`),
  ],
);

/**
 * One row per round (plan D10: readings during surgery get their own table, so 24 rounds a case
 * stay out of the Visits screens and out of what is sent to OpenEMR). The LOINC code and unit of
 * each column: ROUND_READING_CODES in @firstline/shared/anesthesia. Temperature is in °C.
 */
export const caseReadings = pgTable(
  "case_readings",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    ...entryColumns(),
    pulse: numeric("pulse", { mode: "number" }),
    systolic: numeric("systolic", { mode: "number" }),
    diastolic: numeric("diastolic", { mode: "number" }),
    spo2: numeric("spo2", { mode: "number" }),
    etco2: numeric("etco2", { mode: "number" }),
    respiration: numeric("respiration", { mode: "number" }),
    temperature: numeric("temperature", { mode: "number" }),
    // Surgeon-led: 'yes' | 'no'.
    respondsToVoice: varchar("responds_to_voice", { length: 8 }).$type<"yes" | "no">(),
  },
  (table) => [
    index("case_readings_case_happened_idx").on(table.caseId, table.happenedAt),
    uniqueIndex("case_readings_replaces_idx").on(table.replaces).where(sql`${table.replaces} IS NOT NULL`),
  ],
);

/** One pause of the surgical safety checklist with its answers (plan D17). */
export const caseChecklist = pgTable(
  "case_checklist",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    ...entryColumns(),
    pause: varchar("pause", { length: 32 }).$type<PauseKey>().notNull(),
    // { <item>: 'done' | <answer> }. Items not present were left unticked.
    answers: jsonb("answers").$type<Record<string, string>>().default({}).notNull(),
  },
  (table) => [
    index("case_checklist_case_happened_idx").on(table.caseId, table.happenedAt),
    uniqueIndex("case_checklist_replaces_idx").on(table.replaces).where(sql`${table.replaces} IS NOT NULL`),
  ],
);

/**
 * The controlled-drug log of a case (plan D18): how much was drawn up and how much was wasted,
 * and who witnessed the waste. The amount given is added up from `case_doses`, never typed twice.
 */
export const caseControlledDrugs = pgTable(
  "case_controlled_drugs",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    ...entryColumns(),
    drug: text("drug").notNull(),
    drugKey: varchar("drug_key", { length: 64 }),
    drawnUp: numeric("drawn_up", { mode: "number" }),
    wasted: numeric("wasted", { mode: "number" }),
    unit: varchar("unit", { length: 32 }).notNull(),
    witnessUserId: uuid("witness_user_id").references(() => users.id, { onDelete: "set null" }),
    witnessName: text("witness_name"),
  },
  (table) => [
    index("case_controlled_drugs_case_happened_idx").on(table.caseId, table.happenedAt),
    uniqueIndex("case_controlled_drugs_replaces_idx")
      .on(table.replaces)
      .where(sql`${table.replaces} IS NOT NULL`),
  ],
);

/**
 * The assessment before the operation. It belongs to the patient and may come before its case
 * (`case_id` null). A revision is a new row that replaces the old one. Allergies and weight are
 * read from the chart, never copied here.
 */
export const anesthesiaAssessments = pgTable(
  "anesthesia_assessments",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    caseId: uuid("case_id").references(() => surgicalCases.id, { onDelete: "set null" }),
    // When the patient was assessed.
    happenedAt: timestamp("happened_at", { withTimezone: true }).notNull(),
    enteredAt: timestamp("entered_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    authorName: text("author_name").notNull(),
    deviceId: varchar("device_id", { length: 128 }).notNull(),
    uploadedById: uuid("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
    status: caseEntryStatusEnum("status").default("final").notNull(),
    struckAt: timestamp("struck_at", { withTimezone: true }),
    struckById: uuid("struck_by_id").references(() => users.id, { onDelete: "set null" }),
    struckByName: text("struck_by_name"),
    replaces: uuid("replaces"),
    // ASA physical status 1 to 6, and the emergency mark.
    asaClass: smallint("asa_class"),
    asaEmergency: boolean("asa_emergency").default(false).notNull(),
    // Airway findings and history items as the screen keeps them (item → answer).
    airway: jsonb("airway").$type<Record<string, unknown>>().default({}).notNull(),
    lastSolidsAt: timestamp("last_solids_at", { withTimezone: true }),
    lastClearFluidsAt: timestamp("last_clear_fluids_at", { withTimezone: true }),
    history: jsonb("history").$type<Record<string, unknown>>().default({}).notNull(),
    plan: text("plan"),
    consentNoted: boolean("consent_noted").default(false).notNull(),
    ready: boolean("ready").default(false).notNull(),
    note: text("note"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("anesthesia_assessments_patient_happened_idx").on(table.patientId, table.happenedAt),
    index("anesthesia_assessments_case_idx").on(table.caseId),
    uniqueIndex("anesthesia_assessments_replaces_idx")
      .on(table.replaces)
      .where(sql`${table.replaces} IS NOT NULL`),
  ],
);

// ── The organization's lists ───────────────────────────────────────────────────────────────

/**
 * Case templates (plan D5): the order of steps, which drugs show as buttons, which reminders
 * apply. A template holds no dose and charts nothing. An empty table means the built-in
 * starters (TEMPLATES in @firstline/shared/anesthesia). Rows are retired (`active` false), never
 * deleted: cases keep their `template_key`.
 */
export const caseTemplates = pgTable("case_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 64 }).notNull().unique(),
  name: text("name").notNull(),
  technique: text("technique"),
  steps: jsonb("steps").$type<StepKind[]>().default([]).notNull(),
  drugButtons: jsonb("drug_buttons").$type<string[]>().default([]).notNull(),
  reminders: jsonb("reminders").$type<ReminderKey[]>().default([]).notNull(),
  active: boolean("active").default(true).notNull(),
  position: integer("position").default(0).notNull(),
  updatedById: uuid("updated_by_id").references(() => users.id, { onDelete: "set null" }),
  updatedByName: text("updated_by_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * The drug pick list: a name, the strengths stocked, the unit and route a dose form starts on,
 * a class for colour, and whether the drug counts for the controlled-drug log. A pick list, not
 * a rulebook: it holds no dose and no limit. An empty table means the built-in list (DRUG_LIST).
 */
export const drugList = pgTable("drug_list", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 64 }).notNull().unique(),
  name: text("name").notNull(),
  strengths: jsonb("strengths").$type<string[]>().default([]).notNull(),
  unit: varchar("unit", { length: 32 }).notNull(),
  route: varchar("route", { length: 64 }).notNull(),
  drugClass: varchar("drug_class", { length: 64 }),
  controlled: boolean("controlled").default(false).notNull(),
  antibiotic: boolean("antibiotic").default(false).notNull(),
  active: boolean("active").default(true).notNull(),
  position: integer("position").default(0).notNull(),
  updatedById: uuid("updated_by_id").references(() => users.id, { onDelete: "set null" }),
  updatedByName: text("updated_by_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Which table of local anesthetic limits the organization uses (plan D22). Every choice is a new
 * row with who picked it and when; the newest is the one in use, and `table_id` null switches
 * the check off. The published tables' numbers are NOT here: they live in
 * packages/shared/src/anesthesia/localAnestheticLimits.ts with their sources, and the server
 * never works out or returns a dose. `own_rows` holds the organization's own rows as typed.
 */
export const laLimitTables = pgTable(
  "la_limit_tables",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tableId: varchar("table_id", { length: 32 }).$type<LimitTableId>(),
    ownRows: jsonb("own_rows").$type<OwnRowDraft[]>().default([]).notNull(),
    pickedById: uuid("picked_by_id").references(() => users.id, { onDelete: "set null" }),
    pickedByName: text("picked_by_name"),
    pickedAt: timestamp("picked_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("la_limit_tables_picked_at_idx").on(table.pickedAt)],
);

/**
 * A clearance mark someone gave by hand (plan D16). Used for "Triage: cleared" when the
 * organization asks for both clearances: triage can then say so before the status moves, since
 * the status waits for the anesthesia assessment. Every change is a new row with who and when;
 * the newest row of a patient and kind is the one in use. Nothing here is synced to phones:
 * the web chart reads it through /api/anesthesia/clearance. "Anesthesia: ready" has no row
 * here: it is read from the newest assessment.
 */
export const patientClearances = pgTable(
  "patient_clearances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    kind: varchar("kind", { length: 32 }).notNull(),
    cleared: boolean("cleared").notNull(),
    markedById: uuid("marked_by_id").references(() => users.id, { onDelete: "set null" }),
    markedByName: text("marked_by_name"),
    markedAt: timestamp("marked_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("patient_clearances_patient_idx").on(table.patientId, table.kind, table.markedAt)],
);

export type PatientClearance = typeof patientClearances.$inferSelect;

export type OrgFeatureFlag = typeof orgFeatureFlags.$inferSelect;
export type SurgicalCase = typeof surgicalCases.$inferSelect;
export type NewSurgicalCase = typeof surgicalCases.$inferInsert;
export type CaseStaffMember = typeof caseStaff.$inferSelect;
export type CaseEventRecord = typeof caseEvents.$inferSelect;
export type CaseDoseRecord = typeof caseDoses.$inferSelect;
export type CaseFluidRecord = typeof caseFluids.$inferSelect;
export type CaseReadingRecord = typeof caseReadings.$inferSelect;
export type CaseChecklistRecord = typeof caseChecklist.$inferSelect;
export type CaseControlledDrugRecord = typeof caseControlledDrugs.$inferSelect;
export type AnesthesiaAssessment = typeof anesthesiaAssessments.$inferSelect;
export type CaseTemplateRecord = typeof caseTemplates.$inferSelect;
export type DrugListRecord = typeof drugList.$inferSelect;
export type LaLimitTableChoice = typeof laLimitTables.$inferSelect;
