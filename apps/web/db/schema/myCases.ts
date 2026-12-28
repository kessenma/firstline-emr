// db/schema/myCases.ts
// My cases (docs/features/my-cases/contract.md, Tables): the plan's people, a planner's drafts and
// what was published, each mission's case settings, its planner and anesthesia-lead markers, its
// local staff list, and calls for someone to take a case. The case itself is the anesthesia
// record's `surgical_cases` row (plan D1), with its plan columns in anesthesia.ts.
//
// Every table has an `id` primary key (the `powersync` publication covers every table; restores
// match rows on `id`). Mission-keyed rows carry `mission_id` (nullable, for the foreign key) and
// `scope_key` (never null: the mission id as text, or `org` for an organization without
// missions), because a NULL key never lands in a sync bucket.
//
// `demo_space`: demo servers only (contract, Demo spaces). case_assignments and case_calls get it
// from their patient by trigger (db/migrations/my_cases.sql); the five mission-keyed tables from
// the caller's session and from a visitor's copy. Null everywhere on an organization's server.

import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type {
  AnesthesiaSource,
  AssignmentRole,
  AssignmentState,
  AssignmentVia,
  CallCloseReason,
  CallGap,
  CaseStyle,
  DayArrangedBy,
  DraftData,
  DraftEditedOn,
  Itinerary,
  MissionRole,
  PublicationSummary,
} from "@firstline/shared/my-cases";
import { demoSpace } from "./demoSpace";
import { missions } from "./missions";
import { patients } from "./patients";
import { users } from "./users";
import { surgicalCases } from "./anesthesia";

const at = (name: string) => timestamp(name, { withTimezone: true });

/** The mission's local staff (D13): names and a role label, no account. */
export const missionLocalStaff = pgTable(
  "mission_local_staff",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "cascade" }),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    name: text("name").notNull(),
    // Free text such as "Nurse anesthetist": a label, never a right.
    role: varchar("role", { length: 64 }),
    active: boolean("active").default(true).notNull(),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: at("created_at").defaultNow().notNull(),
    updatedAt: at("updated_at").defaultNow().notNull(),
  },
  (t) => [index("mission_local_staff_scope_idx").on(t.scopeKey)],
);

/** The plan's people (D3): changeable rows, separate from the append-only case_staff. */
export const caseAssignments = pgTable(
  "case_assignments",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    caseId: uuid("case_id")
      .references(() => surgicalCases.id, { onDelete: "cascade" })
      .notNull(),
    // Set by the server from the case.
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "set null" }),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    // Null for a typed or local staff name.
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    localStaffId: uuid("local_staff_id").references(() => missionLocalStaff.id, {
      onDelete: "set null",
    }),
    role: varchar("role", { length: 32 }).$type<AssignmentRole>().notNull(),
    state: varchar("state", { length: 8 }).$type<AssignmentState>().default("on").notNull(),
    via: varchar("via", { length: 16 }).$type<AssignmentVia>().default("planner").notNull(),
    addedById: uuid("added_by_id").references(() => users.id, { onDelete: "set null" }),
    addedByName: text("added_by_name"),
    // When the row became live on the list; null for an ask not yet accepted. Only live rows
    // (state 'on', published, not removed, with an account) put the chart on a phone.
    publishedAt: at("published_at"),
    removedAt: at("removed_at"),
    removedById: uuid("removed_by_id").references(() => users.id, { onDelete: "set null" }),
    removedByName: text("removed_by_name"),
    createdAt: at("created_at").defaultNow().notNull(),
    updatedAt: at("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("case_assignments_case_idx").on(t.caseId),
    index("case_assignments_user_idx").on(t.userId, t.removedAt),
    uniqueIndex("case_assignments_case_user_live_idx")
      .on(t.caseId, t.userId)
      .where(sql`${t.removedAt} is null and ${t.userId} is not null`),
  ],
);

/** A planner's draft of one mission day (D4). */
export const caseListDrafts = pgTable(
  "case_list_drafts",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "cascade" }),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    day: date("day", { mode: "string" }).notNull(),
    data: jsonb("data").$type<DraftData>().notNull(),
    editedById: uuid("edited_by_id").references(() => users.id, { onDelete: "set null" }),
    editedByName: text("edited_by_name"),
    editedAt: at("edited_at").defaultNow().notNull(),
    editedOn: varchar("edited_on", { length: 8 }).$type<DraftEditedOn>().default("web").notNull(),
    remindedAt: at("reminded_at"),
    createdAt: at("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("case_list_drafts_scope_day_space").on(t.scopeKey, t.day, t.demoSpace).nullsNotDistinct(),
  ],
);

/** What was published, per mission day. Append-only. */
export const caseListPublications = pgTable(
  "case_list_publications",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "cascade" }),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    day: date("day", { mode: "string" }).notNull(),
    publishedById: uuid("published_by_id").references(() => users.id, { onDelete: "set null" }),
    publishedByName: text("published_by_name"),
    publishedAt: at("published_at").defaultNow().notNull(),
    summary: jsonb("summary").$type<PublicationSummary>().default(sql`'{}'::jsonb`).notNull(),
    sentToChat: boolean("sent_to_chat").default(false).notNull(),
  },
  (t) => [index("case_list_publications_scope_day_idx").on(t.scopeKey, t.day, t.publishedAt)],
);

/** One row per mission key: how the mission's case list works (D2, D9, D10, D13, D17). */
export const missionCaseSettings = pgTable(
  "mission_case_settings",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "cascade" }),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    style: varchar("style", { length: 16 }).$type<CaseStyle>().default("pick_own").notNull(),
    itinerary: varchar("itinerary", { length: 16 }).$type<Itinerary>().default("on_ground").notNull(),
    dayArrangedBy: varchar("day_arranged_by", { length: 8 })
      .$type<DayArrangedBy>()
      .default("on_case")
      .notNull(),
    anesthesiaSource: varchar("anesthesia_source", { length: 16 })
      .$type<AnesthesiaSource>()
      .default("visiting")
      .notNull(),
    timeZone: varchar("time_zone", { length: 64 }),
    rooms: jsonb("rooms").$type<string[]>().default(sql`'[]'::jsonb`).notNull(),
    reminderTime: varchar("reminder_time", { length: 5 }).default("17:00").notNull(),
    reminderPush: boolean("reminder_push").default(true).notNull(),
    // Sweep bookkeeping (D10, D17). Never copied between missions.
    noListRemindedOn: date("no_list_reminded_on", { mode: "string" }),
    preArrivalRemindedAt: at("pre_arrival_reminded_at"),
    updatedById: uuid("updated_by_id").references(() => users.id, { onDelete: "set null" }),
    updatedAt: at("updated_at").defaultNow().notNull(),
    createdAt: at("created_at").defaultNow().notNull(),
  },
  (t) => [unique("mission_case_settings_scope_space").on(t.scopeKey, t.demoSpace).nullsNotDistinct()],
);

/** Planner and anesthesia-lead markers per mission (D5). */
export const missionRoles = pgTable(
  "mission_roles",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "cascade" }),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    role: varchar("role", { length: 16 }).$type<MissionRole>().notNull(),
    addedById: uuid("added_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: at("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("mission_roles_scope_user_role_space")
      .on(t.scopeKey, t.userId, t.role, t.demoSpace)
      .nullsNotDistinct(),
    index("mission_roles_user_idx").on(t.userId),
  ],
);

/** "Ask who can take this" (D16). One open call per case and gap. */
export const caseCalls = pgTable(
  "case_calls",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    caseId: uuid("case_id")
      .references(() => surgicalCases.id, { onDelete: "cascade" })
      .notNull(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "set null" }),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    gap: varchar("gap", { length: 16 }).$type<CallGap>().notNull(),
    sentById: uuid("sent_by_id").references(() => users.id, { onDelete: "set null" }),
    sentByName: text("sent_by_name"),
    sentAt: at("sent_at").defaultNow().notNull(),
    recipientCount: integer("recipient_count").default(0).notNull(),
    closedAt: at("closed_at"),
    closedById: uuid("closed_by_id").references(() => users.id, { onDelete: "set null" }),
    closedByName: text("closed_by_name"),
    closeReason: varchar("close_reason", { length: 16 }).$type<CallCloseReason>(),
  },
  (t) => [
    index("case_calls_case_idx").on(t.caseId),
    uniqueIndex("case_calls_open_idx").on(t.caseId, t.gap).where(sql`${t.closedAt} is null`),
  ],
);

export type CaseAssignment = typeof caseAssignments.$inferSelect;
export type NewCaseAssignment = typeof caseAssignments.$inferInsert;
export type CaseListDraft = typeof caseListDrafts.$inferSelect;
export type CaseListPublication = typeof caseListPublications.$inferSelect;
export type MissionCaseSettingsRow = typeof missionCaseSettings.$inferSelect;
export type MissionRoleRowDb = typeof missionRoles.$inferSelect;
export type MissionLocalStaffRow = typeof missionLocalStaff.$inferSelect;
export type CaseCall = typeof caseCalls.$inferSelect;
