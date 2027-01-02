// db/schema/specialties.ts
//
// Specialties as tables (docs/features/specialties-and-demo-entry/README.md, "The end state"):
//
//   specialty_fields      orthopedics, anesthesia, mental health, and `unsorted`
//   specialties           the names under a field
//   user_specialties      what a person holds
//   patient_specialties   what a patient holds
//
// Since the cutover these tables are the only place specialties live: the two list columns
// (one on users, one on patients) are gone. The server reads them through
// lib/specialties/read.ts and writes them through lib/specialties/assign.ts, which calls the
// functions of db/migrations/specialties.sql (also at the end of the cutover's migration; a
// fresh install applies the file after the baseline).
//
// Built-in fields and specialties have fixed keys and ids worked out from the key, the same on
// every server; that file writes them. A name a restore puts back that matches no specialty
// becomes a specialty of the field `unsorted`, retired from its first day.
//
// A holdings row has an id worked out from its pair and the demo space of its person or
// patient (null everywhere but in a demo visitor's copy); a trigger fills both.
//
// All four are in the sync rules and in the phone's local schema since the cutover. Every
// table has a primary key, because the sync publication covers all tables and a published
// table without one refuses updates and deletes.

import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { demoSpace } from "./demoSpace";
import { patients } from "./patients";
import { users } from "./users";

export const specialtyFields = pgTable("specialty_fields", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Stable name for code: "orthopedics", "anesthesia", "mental_health", "unsorted".
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  // No practitioner of the field has reviewed it yet: shown as Beta.
  beta: boolean("beta").default(false).notNull(),
  // This organization uses the field (its specialties are offered).
  inUse: boolean("in_use").default(false).notNull(),
  sort: integer("sort").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const specialties = pgTable(
  "specialties",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fieldId: uuid("field_id")
      .notNull()
      .references(() => specialtyFields.id),
    key: text("key").notNull().unique(),
    // The name as the two array columns hold it. Unique with case and outer white space
    // ignored (the chart rule compares names the same way), so "same name" and "same row" are
    // the same test. The index is on the md5 of that, so a name of any length can be kept.
    name: text("name").notNull(),
    // May be put on a patient.
    onPatients: boolean("on_patients").default(true).notNull(),
    sort: integer("sort").default(0).notNull(),
    // No longer offered; holders keep it.
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("specialties_name_idx").on(sql`md5(lower(btrim(${table.name}, E' \\t\\r\\n')))`),
    index("specialties_field_idx").on(table.fieldId),
  ],
);

export const userSpecialties = pgTable(
  "user_specialties",
  {
    // Worked out from the pair by a trigger; the default only lets an insert leave it out.
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    specialtyId: uuid("specialty_id")
      .notNull()
      .references(() => specialties.id),
    // Order within the person's specialties (0 first).
    position: integer("position").default(0).notNull(),
    // The person's demo space (lib/demo/spaces.ts); null everywhere else. Filled by a trigger.
    demoSpace: demoSpace(),
  },
  (table) => [
    uniqueIndex("user_specialties_pair_idx").on(table.userId, table.specialtyId),
    index("user_specialties_specialty_idx").on(table.specialtyId),
  ],
);

export const patientSpecialties = pgTable(
  "patient_specialties",
  {
    // Worked out from the pair by a trigger; the default only lets an insert leave it out.
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    specialtyId: uuid("specialty_id")
      .notNull()
      .references(() => specialties.id),
    // Order within the patient's specialties, as in patients.specialties (0 first).
    position: integer("position").default(0).notNull(),
    // The patient's demo space (lib/demo/spaces.ts); null everywhere else. Filled by a trigger.
    demoSpace: demoSpace(),
  },
  (table) => [
    uniqueIndex("patient_specialties_pair_idx").on(table.patientId, table.specialtyId),
    index("patient_specialties_specialty_idx").on(table.specialtyId),
    index("patient_specialties_demo_space_idx")
      .on(table.demoSpace)
      .where(sql`${table.demoSpace} is not null`),
  ],
);

export type SpecialtyFieldRow = typeof specialtyFields.$inferSelect;
export type SpecialtyRow = typeof specialties.$inferSelect;
