// db/schema/providerKinds.ts
//
// Kinds of care provider (docs/features/clinician-roles; the work order
// docs/features/specialties-and-demo-entry, D29 and phase K1).
//
// A kind is a person's own answer to "what kind of care provider are you?" ("Nurse"), kept
// on their account with where they are in their training (users.provider_kind_id,
// users.training_stage; db/schema/users.ts). An admin of the organization accepts it. It is a
// label and never a right: nothing that opens a chart, decides what a phone holds or lets
// someone prescribe reads it (lib/providerKinds/label.guard.test.ts).
//
// The rows are built in, the same on every server, written by
// db/migrations/provider_kinds.sql with ids worked out from their keys
// (lib/providerKinds/builtin.ts). No route writes this table.
import { sql } from "drizzle-orm";
import { check, integer, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

export const providerKinds = pgTable(
  "provider_kinds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Stable name for code and for requests: "doctor", "nurse".
    key: varchar("key", { length: 64 }).notNull().unique(),
    // The words shown after a person's name: "Doctor", "Nurse anesthetist".
    name: varchar("name", { length: 120 }).notNull(),
    // The specialty field the kind belongs to (specialty_fields.id): it is offered only while
    // the organization uses that field. Null: offered whatever fields are in use.
    // Deliberately not a foreign key. A restore that replaces the specialty catalogue empties
    // specialty_fields with TRUNCATE ... CASCADE, which follows every foreign key that points
    // at it, and from here on to `users`: the link would let a restore of the catalogue empty
    // the accounts. A field's id is worked out from its key, so it is the same after a restore.
    fieldId: uuid("field_id"),
    // Which accounts are offered the kind: clinician, triage or both.
    audience: varchar("audience", { length: 16 }).default("both").notNull(),
    // WHO's ISCO-08 unit group(s) for the occupation, as text ("2221"); for reports, never read
    // by a rule. Null when none was confirmed.
    whoGroup: varchar("who_group", { length: 32 }),
    sort: integer("sort").default(0).notNull(),
    // No longer offered. People who hold it keep it.
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("provider_kinds_audience_known", sql`${table.audience} IN ('clinician', 'triage', 'both')`),
  ],
);

export type ProviderKindRow = typeof providerKinds.$inferSelect;
