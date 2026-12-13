// db/schema/dataExchange.ts
// Server-only tables for data exchange with other systems (FHIR export, import, sending to
// OpenEMR). Never part of the PowerSync sync rules.
import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * Links a Firstline row to its id on another server. Import uses it to recognise records it has
 * seen before; sending uses it to decide between create and update.
 */
export const externalIdentifiers = pgTable(
  "external_identifiers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // FHIR resource type the local row maps to, e.g. "Patient", "Condition".
    resourceType: varchar("resource_type", { length: 64 }).notNull(),
    // Firstline row id (uuid of the patient, list item, note, …).
    localId: uuid("local_id").notNull(),
    // The other server's base URL (or another system URI).
    system: text("system").notNull(),
    // The id on the other server (FHIR logical id).
    externalId: text("external_id").notNull(),
    // A second id some servers need, e.g. OpenEMR's numeric patient id for its own API.
    externalAltId: text("external_alt_id"),
    // Last known version on the other server (meta.versionId), when it reports one.
    externalVersion: text("external_version"),
    // The exchange job that created this link, if any (fhir_jobs arrives in Phase 2).
    createdByJobId: uuid("created_by_job_id"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("external_identifiers_local_unique").on(t.resourceType, t.localId, t.system),
    uniqueIndex("external_identifiers_external_unique").on(
      t.system,
      t.resourceType,
      t.externalId,
    ),
    index("external_identifiers_job_idx").on(t.createdByJobId),
  ],
);

/**
 * One row per exchange action (export, import, undo, connect, send, …): who, what, counts,
 * when. Never holds patient content.
 */
export const dataExchangeLog = pgTable(
  "data_exchange_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // export, export_all, import, undo_import, connect, disconnect, pull, send, …
    action: varchar("action", { length: 32 }).notNull(),
    // succeeded, failed, started, partial
    outcome: varchar("outcome", { length: 16 }).notNull().default("succeeded"),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    // Name snapshot so the log still reads after the user is removed.
    userName: text("user_name"),
    connectionId: uuid("connection_id"),
    jobId: uuid("job_id"),
    // Counts only (e.g. { patients: 12, conditions: 40, failed: 1 }); no patient content.
    counts: jsonb("counts").$type<Record<string, number>>(),
    // Short, content-free detail such as "fhir-bundle" or an error class.
    detail: text("detail"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("data_exchange_log_created_idx").on(t.createdAt),
    index("data_exchange_log_action_idx").on(t.action),
  ],
);

export type ExternalIdentifier = typeof externalIdentifiers.$inferSelect;
export type NewExternalIdentifier = typeof externalIdentifiers.$inferInsert;
export type DataExchangeLogEntry = typeof dataExchangeLog.$inferSelect;
export type NewDataExchangeLogEntry = typeof dataExchangeLog.$inferInsert;
