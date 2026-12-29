// db/schema/anesthesiaRound2.ts
// The anesthesia record, round 2 (docs/features/anesthesia/round-2/contract.md, Tables): drips
// and the handoff after a case (two entry tables, with the entry columns of anesthesia.ts),
// asking for anesthesia with its history, a mission's Anesthesia settings, the history of the
// two lists a lead may change, and the drugs sheet of a mission with its history.
//
// The columns round 2 adds to tables that were there are in their own files: `kind` and
// `short_kind` on surgical_cases (anesthesia.ts), `case_id` on patient_media (patients.ts),
// `anesthesia_leads_edit_lists` on organization_profile (organization.ts).
//
// Every table has an `id` primary key (the `powersync` publication covers every table; restores
// match rows on `id`). Mission-keyed rows carry `mission_id` and `scope_key` as My cases' tables
// do (myCases.ts): a NULL key never lands in a sync bucket.
//
// Draft clinical lists (request reasons, destinations) are text here, with the values checked in
// @firstline/shared/anesthesia, so a clinician's correction needs no database change. Nothing in
// these tables holds a preset dose, a proposed rate or a limit.
//
// `demo_space`: demo servers only. The entry tables and requests get it from their patient, a
// request's history from its request, the sheet's history from its row, all by trigger
// (db/migrations/anesthesia_round2.sql); the settings and the sheet's rows from a visitor's copy
// and, later, from the caller's session. anesthesia_list_changes has none: the two lists cannot
// be saved on a demo.
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type {
  InfusionStepKind,
  InfusionTotalSource,
  LeadEditableList,
  ListChangeByAs,
  ListChangeKind,
  MissionDestination,
  RequestCloseReason,
  RequestEventKind,
  RequestReason,
  RequestUrgency,
  SheetKeepers,
} from "@firstline/shared/anesthesia";
import { entryColumns, surgicalCases } from "./anesthesia";
import { demoSpace } from "./demoSpace";
import { missions } from "./missions";
import { patients } from "./patients";
import { users } from "./users";

const at = (name: string) => timestamp(name, { withTimezone: true });

// ── Entries of the record ──────────────────────────────────────────────────────────────────

/**
 * Drips. One entry per start, change of rate and stop; `infusion_id` is the start's id. The rate
 * and its unit are as typed, the total is filled in by a person. Nothing is worked out here.
 */
export const caseInfusionSteps = pgTable(
  "case_infusion_steps",
  {
    demoSpace: demoSpace(),
    ...entryColumns(),
    // The start entry's id. No foreign key: a stop may reach the server before its start.
    infusionId: uuid("infusion_id").notNull(),
    step: varchar("step", { length: 8 }).$type<InfusionStepKind>().notNull(),
    // As shown: a list name or free text. On every step, so one entry reads alone.
    drug: text("drug").notNull(),
    drugKey: varchar("drug_key", { length: 64 }),
    // As typed. Never parsed.
    strength: text("strength"),
    route: varchar("route", { length: 64 }),
    // On a start and a change of rate. As typed, never converted.
    rate: numeric("rate", { mode: "number" }),
    rateUnit: varchar("rate_unit", { length: 32 }),
    // On a stop only: what a person filled in, and whether they typed it or took the screen's
    // figure.
    total: numeric("total", { mode: "number" }),
    totalUnit: varchar("total_unit", { length: 32 }),
    totalSource: varchar("total_source", { length: 8 }).$type<InfusionTotalSource>(),
  },
  (table) => [
    index("case_infusion_steps_case_happened_idx").on(table.caseId, table.happenedAt),
    uniqueIndex("case_infusion_steps_replaces_idx").on(table.replaces).where(sql`${table.replaces} IS NOT NULL`),
    index("case_infusion_steps_infusion_idx").on(table.infusionId),
  ],
);

/** After the case: where the patient went and who took over. */
export const caseHandoffs = pgTable(
  "case_handoffs",
  {
    demoSpace: demoSpace(),
    ...entryColumns(),
    // A destination key: a built-in one or one the mission's list added.
    wentTo: varchar("went_to", { length: 64 }).notNull(),
    // The destination as it was shown when this was charted.
    wentToLabel: varchar("went_to_label", { length: 80 }).notNull(),
    wentToNote: text("went_to_note"),
    receiverUserId: uuid("receiver_user_id").references(() => users.id, { onDelete: "set null" }),
    // Their name as it was then, or a typed name.
    receiverName: text("receiver_name"),
    // As typed. A label, never a right.
    receiverRole: varchar("receiver_role", { length: 64 }),
  },
  (table) => [
    index("case_handoffs_case_happened_idx").on(table.caseId, table.happenedAt),
    uniqueIndex("case_handoffs_replaces_idx").on(table.replaces).where(sql`${table.replaces} IS NOT NULL`),
  ],
);

// ── Asking for anesthesia ──────────────────────────────────────────────────────────────────

/**
 * A request for anesthesia: a changeable row like case_calls, one open request per patient. A
 * case made for the patient closes it (trigger anesthesia_request_closed_by_case).
 */
export const anesthesiaRequests = pgTable(
  "anesthesia_requests",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "set null" }),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    reason: varchar("reason", { length: 32 }).$type<RequestReason>().notNull(),
    // Only with the reason `other`.
    reasonOther: varchar("reason_other", { length: 80 }),
    urgency: varchar("urgency", { length: 8 }).$type<RequestUrgency>().notNull(),
    wantedOn: date("wanted_on", { mode: "string" }),
    askedById: uuid("asked_by_id").references(() => users.id, { onDelete: "set null" }),
    askedByName: text("asked_by_name").notNull(),
    askedAt: at("asked_at").defaultNow().notNull(),
    heldById: uuid("held_by_id").references(() => users.id, { onDelete: "set null" }),
    heldByName: text("held_by_name"),
    heldSince: at("held_since"),
    // When an untaken "now" request was passed up. Set once.
    toldAgainAt: at("told_again_at"),
    closedAt: at("closed_at"),
    closedById: uuid("closed_by_id").references(() => users.id, { onDelete: "set null" }),
    closedByName: text("closed_by_name"),
    closeReason: varchar("close_reason", { length: 16 }).$type<RequestCloseReason>(),
    // The case that closed it.
    caseId: uuid("case_id").references(() => surgicalCases.id, { onDelete: "set null" }),
    recipientCount: integer("recipient_count").default(0).notNull(),
    createdAt: at("created_at").defaultNow().notNull(),
    updatedAt: at("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("anesthesia_requests_open_idx").on(t.patientId).where(sql`${t.closedAt} is null`),
    index("anesthesia_requests_scope_open_idx").on(t.scopeKey).where(sql`${t.closedAt} is null`),
  ],
);

/** A request's history: one line per move. Append-only, server only. */
export const anesthesiaRequestEvents = pgTable(
  "anesthesia_request_events",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .references(() => anesthesiaRequests.id, { onDelete: "cascade" })
      .notNull(),
    what: varchar("what", { length: 16 }).$type<RequestEventKind>().notNull(),
    byId: uuid("by_id").references(() => users.id, { onDelete: "set null" }),
    byName: text("by_name"),
    toId: uuid("to_id").references(() => users.id, { onDelete: "set null" }),
    toName: text("to_name"),
    at: at("at").defaultNow().notNull(),
  },
  (t) => [index("anesthesia_request_events_request_idx").on(t.requestId, t.at)],
);

// ── A mission's Anesthesia settings ────────────────────────────────────────────────────────

/** One row per mission key; no row means the defaults (missionAnesthesiaDefaults). */
export const missionAnesthesiaSettings = pgTable(
  "mission_anesthesia_settings",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "cascade" }),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    // Show a worked-out figure beside a drip's total field. Off unless a lead switches it on.
    dripFigure: boolean("drip_figure").default(false).notNull(),
    // Show the last round, with its age, on the Theatre list.
    listLastRound: boolean("list_last_round").default(true).notNull(),
    // Minutes between rounds in recovery (a draft; the bounds are in shared code).
    recoveryRoundMinutes: integer("recovery_round_minutes").default(15).notNull(),
    // The mission's own list of places a patient goes after a case. Empty: the built-in list.
    destinations: jsonb("destinations").$type<MissionDestination[]>().default(sql`'[]'::jsonb`).notNull(),
    // Who keeps the mission's drugs sheet (the drugs plan, D7).
    sheetKeepers: varchar("sheet_keepers", { length: 16 }).$type<SheetKeepers>().default("lead").notNull(),
    updatedById: uuid("updated_by_id").references(() => users.id, { onDelete: "set null" }),
    updatedByName: text("updated_by_name"),
    updatedAt: at("updated_at").defaultNow().notNull(),
    createdAt: at("created_at").defaultNow().notNull(),
  },
  (t) => [unique("mission_anesthesia_settings_scope_space").on(t.scopeKey, t.demoSpace).nullsNotDistinct()],
);

// ── The lists a lead may change ────────────────────────────────────────────────────────────

/**
 * The history of the drug list and the case templates: one line per saved change, an admin's or
 * a lead's (plan D23). Append-only, server only. No demo_space: the lists cannot be saved on a
 * demo.
 */
export const anesthesiaListChanges = pgTable(
  "anesthesia_list_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    list: varchar("list", { length: 16 }).$type<LeadEditableList>().notNull(),
    rowKey: varchar("row_key", { length: 64 }).notNull(),
    change: varchar("change", { length: 16 }).$type<ListChangeKind>().notNull(),
    before: jsonb("before").$type<Record<string, unknown>>(),
    after: jsonb("after").$type<Record<string, unknown>>(),
    byId: uuid("by_id").references(() => users.id, { onDelete: "set null" }),
    byName: text("by_name"),
    byAs: varchar("by_as", { length: 16 }).$type<ListChangeByAs>().notNull(),
    // The mission the lead leads, when the change was a lead's.
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "set null" }),
    at: at("at").defaultNow().notNull(),
  },
  (t) => [index("anesthesia_list_changes_row_idx").on(t.list, t.rowKey, t.at)],
);

// ── Drugs on a mission (docs/features/anesthesia/drugs-on-a-mission/README.md) ─────────────

/**
 * The drugs sheet: one row per drug and strength on a mission. An amount is a number, a note or
 * both (Kyle, Q72): `amount` and `needed_amount` are optional and in the row's one count unit.
 * Stored fields only: nothing here is added up or compared by the database.
 */
export const missionDrugSheetRows = pgTable(
  "mission_drug_sheet_rows",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "cascade" }),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    // Key in the drug list; null for a typed name.
    drugKey: varchar("drug_key", { length: 64 }),
    name: varchar("name", { length: 255 }).notNull(),
    // As typed. Never parsed.
    strength: text("strength"),
    // The row's one count unit (ampoules, vials, a typed word). Both numbers are in it.
    amountUnit: varchar("amount_unit", { length: 16 }),
    // On site: yes, no or not_known; how many; a short note; who wrote it and when they typed it.
    onSite: varchar("on_site", { length: 16 }).$type<"yes" | "no" | "not_known">().default("not_known").notNull(),
    amount: numeric("amount", { precision: 9, scale: 2, mode: "number" }),
    amountNote: varchar("amount_note", { length: 40 }),
    onSiteByName: text("on_site_by_name"),
    onSiteAt: at("on_site_at"),
    // Needed: a tick a person gives; how many; a short note; who and when.
    needed: boolean("needed").default(false).notNull(),
    neededAmount: numeric("needed_amount", { precision: 9, scale: 2, mode: "number" }),
    neededNote: varchar("needed_note", { length: 40 }),
    neededByName: text("needed_by_name"),
    neededAt: at("needed_at"),
    note: varchar("note", { length: 200 }),
    // `team`, or `local_report` for a row that came from a report a lead took.
    source: varchar("source", { length: 16 }).$type<"team" | "local_report">().default("team").notNull(),
    reportedByName: text("reported_by_name"),
    updatedById: uuid("updated_by_id").references(() => users.id, { onDelete: "set null" }),
    updatedByName: text("updated_by_name"),
    updatedAt: at("updated_at").defaultNow().notNull(),
    createdAt: at("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("mission_drug_sheet_rows_drug_space").on(t.scopeKey, t.name, t.strength, t.demoSpace).nullsNotDistinct(),
  ],
);

/** The sheet's history: one line per changed part of a row. Append-only, server only. */
export const missionDrugSheetChanges = pgTable(
  "mission_drug_sheet_changes",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    rowId: uuid("row_id")
      .references(() => missionDrugSheetRows.id, { onDelete: "cascade" })
      .notNull(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "cascade" }),
    // The three parts of a row that change apart (the drugs plan, D11).
    part: varchar("part", { length: 8 }).$type<"on_site" | "needed" | "row">().notNull(),
    before: jsonb("before").$type<Record<string, unknown>>(),
    after: jsonb("after").$type<Record<string, unknown>>(),
    byId: uuid("by_id").references(() => users.id, { onDelete: "set null" }),
    byName: text("by_name"),
    // When the person typed it, by their device; `at` is when the server stored it.
    typedAt: at("typed_at"),
    at: at("at").defaultNow().notNull(),
    via: varchar("via", { length: 8 }).$type<"web" | "phone" | "report">().notNull(),
    // False for the side of a clash that was not kept.
    kept: boolean("kept").default(true).notNull(),
  },
  (t) => [index("mission_drug_sheet_changes_row_idx").on(t.rowId, t.at)],
);

export type CaseInfusionStepDb = typeof caseInfusionSteps.$inferSelect;
export type CaseHandoffDb = typeof caseHandoffs.$inferSelect;
export type AnesthesiaRequestDb = typeof anesthesiaRequests.$inferSelect;
export type AnesthesiaRequestEventDb = typeof anesthesiaRequestEvents.$inferSelect;
export type MissionAnesthesiaSettingsDb = typeof missionAnesthesiaSettings.$inferSelect;
export type AnesthesiaListChangeDb = typeof anesthesiaListChanges.$inferSelect;
export type MissionDrugSheetRowDb = typeof missionDrugSheetRows.$inferSelect;
export type MissionDrugSheetChangeDb = typeof missionDrugSheetChanges.$inferSelect;
