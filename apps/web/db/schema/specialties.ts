// db/schema/specialties.ts
//
// Specialties as tables (docs/features/specialties-and-demo-entry/README.md, part T):
//
//   specialty_fields      orthopedics, anesthesia, mental health, more later
//   specialties           the names under a field
//   user_specialties      what a person holds
//   patient_specialties   what a patient holds
//
// The two array columns stay: users.doctor_specialty and patients.specialties are what phones,
// released apps and the chart access rule read. The database keeps them and these tables equal,
// in both directions, with the functions and triggers of db/migrations/specialties_mirror.sql
// (also in the migration that created the tables; a fresh install applies the file after the
// baseline). `select * from specialties_in_step()` returns the people and patients where the
// two disagree and must return nothing.
//
// Built-in fields and specialties have fixed keys and ids worked out from the key, the same on
// every server; that file writes them. Nothing reads these tables yet.
//
// Server-only: in no sync rule and not in the phone's schema. Every table has a primary key,
// because the sync publication covers all tables and a published table without one refuses
// updates and deletes.

import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./users";
import { patients } from "./patients";

export const specialtyFields = pgTable("specialty_fields", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Stable name for code: "orthopedics", "anesthesia", "mental_health".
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
    // The name stored in the two array columns. Unique with case and outer spaces ignored, so
    // "same name" and "same row" are the same test.
    name: text("name").notNull(),
    // May be put on a patient.
    onPatients: boolean("on_patients").default(true).notNull(),
    sort: integer("sort").default(0).notNull(),
    // No longer offered; holders keep it.
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("specialties_name_idx").on(sql`lower(btrim(${table.name}))`),
    index("specialties_field_idx").on(table.fieldId),
  ],
);

export const userSpecialties = pgTable(
  "user_specialties",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    specialtyId: uuid("specialty_id")
      .notNull()
      .references(() => specialties.id),
    // Order within the person's specialties, as in users.doctor_specialty (0 first).
    position: smallint("position").default(0).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.specialtyId] }),
    index("user_specialties_specialty_idx").on(table.specialtyId),
  ],
);

export const patientSpecialties = pgTable(
  "patient_specialties",
  {
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    specialtyId: uuid("specialty_id")
      .notNull()
      .references(() => specialties.id),
    // Order within the patient's specialties, as in patients.specialties (0 first).
    position: smallint("position").default(0).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.patientId, table.specialtyId] }),
    index("patient_specialties_specialty_idx").on(table.specialtyId),
  ],
);

export type SpecialtyFieldRow = typeof specialtyFields.$inferSelect;
export type SpecialtyRow = typeof specialties.$inferSelect;
