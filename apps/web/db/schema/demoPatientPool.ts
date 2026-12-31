// db/schema/demoPatientPool.ts
//
// The demo's pool of made-up patients and who has drawn which (Kyle's DP1-DP5: "Add demo
// patients" takes 5 at random into a visitor's own space, in Arabic, English or a mix, with no
// repeats for that visitor until the pool is used up). Only a demo server ever writes either
// table: on an organization's server both stay empty.
//
//   demo_patient_pool   one row per case of apps/web/lib/demo/pool/*.json, copied there by
//                       lib/demo/poolTable.ts (again whenever a file's `version` changes). What a
//                       person types sits in `text`, one key per language ("ar", "en"; a new
//                       language is a new key, no schema change); everything without a language
//                       (age, sex, country, vitals) in `facts`; the test labels in `labels`.
//   demo_pool_draws     one row per case a visitor's space has taken, so the next tap skips it.
//
// `labels` never leave the server: no route answers them, no patient row gets them, and like
// demo_state both tables are server-only (not in the sync rules, the phone schema or any backup
// list; lib/demo/demoState.test.ts checks it). No foreign keys: the reset empties draws of spaces
// that are gone and keeps the pool (lib/demo/resetPlan.ts, lib/demo/visitors.ts).

import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

export const demoPatientPool = pgTable(
  "demo_patient_pool",
  {
    // The case's id in its file: th-001..th-100 (telehealth), sx-001..sx-100 (surgical).
    caseKey: varchar("case_key", { length: 16 }).primaryKey(),
    // Which visitors it is for: a telehealth visitor draws telehealth cases, everyone else surgical.
    kind: varchar("kind", { length: 16 }).notNull(),
    // What a person types, per language: { "ar": { firstName, ..., chiefComplaint }, "en": {...} }.
    text: jsonb("text").notNull(),
    // Language-neutral facts: sex, age, country, phone, weight, and the file's other fields.
    facts: jsonb("facts").notNull(),
    // Test-only answers (expected specialty, look first, reason). Never answered, never copied.
    labels: jsonb("labels").notNull(),
    // The file's `version` when this row was copied.
    dataVersion: integer("data_version").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("demo_patient_pool_kind", sql`${table.kind} in ('telehealth', 'surgical')`),
    index("demo_patient_pool_kind_idx").on(table.kind),
  ],
);

export const demoPoolDraws = pgTable(
  "demo_pool_draws",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // The visitor's space (users.demo_space of their accounts). Not called demo_space: the
    // space triggers and sync buckets are for chart rows, and this is no chart row.
    space: uuid("space").notNull(),
    caseKey: varchar("case_key", { length: 16 }).notNull(),
    // What the visitor picked ("ar", "en" or "mix") and the language this patient was written in.
    choice: varchar("choice", { length: 8 }).notNull(),
    language: varchar("language", { length: 8 }).notNull(),
    // The patient it became (no foreign key: a deleted patient keeps the case drawn).
    patientId: uuid("patient_id"),
    drawnAt: timestamp("drawn_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("demo_pool_draws_space_case_idx").on(table.space, table.caseKey),
    index("demo_pool_draws_space_drawn_idx").on(table.space, table.drawnAt),
  ],
);

export type DemoPatientPoolRow = typeof demoPatientPool.$inferSelect;
export type DemoPoolDrawRow = typeof demoPoolDraws.$inferSelect;
