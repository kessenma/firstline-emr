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
  integer,
  index,
  uniqueIndex,
  pgEnum,
  boolean,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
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

export const fhirJobKindEnum = pgEnum("fhir_job_kind", [
  "export_all",
  "import_file",
  "pull",
  "send",
]);

export const fhirJobStatusEnum = pgEnum("fhir_job_status", [
  // Created, not stepped yet.
  "queued",
  // Being stepped (parse, plan, export, pull, send).
  "running",
  // Import planned: waiting for the admin to confirm the preview.
  "awaiting_confirmation",
  // Confirmed import being written.
  "applying",
  "done",
  "failed",
  "cancelled",
  // An import whose rows were removed again.
  "undone",
]);

/**
 * Long exchange work as a row advanced in steps (D7): the admin page calls "do the next step"
 * until the job is done. A deploy or a closed tab loses nothing.
 */
export const fhirJobs = pgTable(
  "fhir_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: fhirJobKindEnum("kind").notNull(),
    status: fhirJobStatusEnum("status").default("queued").notNull(),
    // Where the next step starts (shape per kind, see lib/fhir/jobs/types.ts).
    cursor: jsonb("cursor").$type<Record<string, unknown>>(),
    // Running totals, e.g. { patients: 12, conditions: 40, failed: 1 }.
    counts: jsonb("counts").$type<Record<string, number>>(),
    // The preview / result report (lib/fhir/jobs/types.ts → JobReport). No file contents.
    report: jsonb("report").$type<Record<string, unknown>>(),
    // Choices made when the job was created (mission for imported patients, patient ids, …).
    options: jsonb("options").$type<Record<string, unknown>>(),
    // Object-storage key of the uploaded or produced file; cleared when the file is deleted.
    fileKey: text("file_key"),
    fileName: text("file_name"),
    fileSize: integer("file_size"),
    connectionId: uuid("connection_id"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    // Short, content-free error class or message for the admin.
    error: text("error"),
    steps: integer("steps").default(0).notNull(),
    // A step holds the job until this time; another caller skips it until then.
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("fhir_jobs_status_idx").on(t.status),
    index("fhir_jobs_created_idx").on(t.createdAt),
  ],
);

/**
 * Doctors and nurses named in imported records (D9). Never a user account; admins may invite
 * them later.
 */
export const importedPractitioners = pgTable(
  "imported_practitioners",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // The other server's base URL (or the file's system).
    sourceSystem: text("source_system").notNull(),
    // The Practitioner id there.
    sourceId: text("source_id").notNull(),
    name: text("name").notNull(),
    role: text("role"),
    email: text("email"),
    phone: text("phone"),
    // How many imported records name this person as author.
    recordCount: integer("record_count").default(0).notNull(),
    linkedUserId: uuid("linked_user_id").references(() => users.id, { onDelete: "set null" }),
    createdByJobId: uuid("created_by_job_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("imported_practitioners_source_unique").on(t.sourceSystem, t.sourceId),
    index("imported_practitioners_job_idx").on(t.createdByJobId),
  ],
);

/**
 * The connected OpenEMR (or other FHIR) server: one row at most. Secrets are encrypted with
 * FHIR_CONNECTION_KEY (lib/fhir/secrets.ts) and never leave the server. Not in backups: a
 * restored backup must not start sending to a server chosen long ago.
 */
export const fhirConnections = pgTable(
  "fhir_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Always true; the unique index keeps the table to one row.
    singleton: boolean("singleton").default(true).notNull(),
    // FHIR base URL, e.g. https://emr.example.org/apis/default/fhir
    baseUrl: text("base_url").notNull(),
    // The admin said this address is on the organization's private network (D12).
    privateNetwork: boolean("private_network").default(false).notNull(),
    // The organization's own certificate authority (PEM; lib/fhir/remote/caCert.ts), trusted in
    // addition to the default roots for requests to this server only (Q54). Null: public roots.
    caCertificate: text("ca_certificate"),
    // "Trust this server's certificate" (Q35; lib/fhir/remote/pinnedCert.ts): the SHA-256
    // fingerprint (colon-separated hex) of the one certificate accepted from this server instead
    // of a certificate-authority check, and that certificate's expiry for the status warning.
    // Null: not used. Never set together with ca_certificate.
    pinnedCertificateSha256: text("pinned_certificate_sha256"),
    pinnedCertificateExpiresAt: timestamp("pinned_certificate_expires_at", { withTimezone: true }),
    // From /fhir/metadata at connect.
    serverSoftware: text("server_software"),
    serverVersion: text("server_version"),
    fhirVersion: text("fhir_version"),
    // Resource types the server says it can create and update, e.g. { Patient: ["create","update"] }.
    capabilities: jsonb("capabilities").$type<Record<string, string[]>>(),
    // Pulling: a backend-services client with a key pair Firstline made (O9).
    pullClientId: text("pull_client_id"),
    pullKeyId: text("pull_key_id"),
    // Private key (JWK JSON), encrypted.
    pullPrivateKeyEnc: text("pull_private_key_enc"),
    // Public key (JWK) the admin pastes into OpenEMR.
    pullPublicJwk: jsonb("pull_public_jwk").$type<Record<string, unknown>>(),
    // Sending: authorization-code client and the refresh token from one OpenEMR sign-in (O9, D20).
    sendClientId: text("send_client_id"),
    sendClientSecretEnc: text("send_client_secret_enc"),
    refreshTokenEnc: text("refresh_token_enc"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    // Scopes granted at the last sign-in.
    grantedScopes: text("granted_scopes"),
    // Who signed in to OpenEMR for sending (display only).
    sendSignedInAs: text("send_signed_in_as"),
    // OpenEMR document category for notes (V13: "medical_record", not "Medical Record").
    documentCategory: text("document_category").default("medical_record").notNull(),
    lastPullAt: timestamp("last_pull_at", { withTimezone: true }),
    lastSendAt: timestamp("last_send_at", { withTimezone: true }),
    lastOkAt: timestamp("last_ok_at", { withTimezone: true }),
    // Short, content-free error for the status screen.
    lastError: text("last_error"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("fhir_connections_singleton").on(t.singleton),
    check("fhir_connections_one_trust_choice", sql`${t.caCertificate} IS NULL OR ${t.pinnedCertificateSha256} IS NULL`),
  ],
);

export type FhirConnection = typeof fhirConnections.$inferSelect;
export type NewFhirConnection = typeof fhirConnections.$inferInsert;
export type FhirJob = typeof fhirJobs.$inferSelect;
export type NewFhirJob = typeof fhirJobs.$inferInsert;
export type ImportedPractitionerRow = typeof importedPractitioners.$inferSelect;
export type NewImportedPractitionerRow = typeof importedPractitioners.$inferInsert;
export type ExternalIdentifier = typeof externalIdentifiers.$inferSelect;
export type NewExternalIdentifier = typeof externalIdentifiers.$inferInsert;
export type DataExchangeLogEntry = typeof dataExchangeLog.$inferSelect;
export type NewDataExchangeLogEntry = typeof dataExchangeLog.$inferInsert;
