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
import { patients } from "./patients";
import type {
  AutoSendMode,
  OutboxState,
  PauseReason,
  SendSource,
  StartChoice,
} from "../../lib/fhir/autosend/types";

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

/**
 * Automatic sending to the connected server (OpenEMR plan, Phase 6): settings and running state,
 * one row per connection. No row means off. Goes with the connection (disconnect starts over
 * with it off). Not in backups, so a restore can't turn sending on; never synced to phones.
 * Kept apart from `fhir_connections` because ticks write it every 15 s, while the connection row
 * is locked for token refreshes. Shapes: lib/fhir/autosend/types.ts.
 */
export const fhirAutoSend = pgTable("fhir_auto_send", {
  connectionId: uuid("connection_id")
    .primaryKey()
    .references(() => fhirConnections.id, { onDelete: "cascade" }),
  // off, all, missions
  mode: varchar("mode", { length: 16 }).$type<AutoSendMode>().default("off").notNull(),
  // The chosen missions' ids (mode = missions).
  missionIds: jsonb("mission_ids").$type<string[]>().default(sql`'[]'::jsonb`).notNull(),
  // When it was last turned on: the scan never looks before this ("changes from now on").
  onSince: timestamp("on_since", { withTimezone: true }),
  // The answer to the prompt after turning it on (Q112): send_existing, changes_only; null =
  // not answered yet. The send job the first answer started.
  startChoice: varchar("start_choice", { length: 16 }).$type<StartChoice>(),
  startJobId: uuid("start_job_id"),
  // admin, sign_in, certificate, version, restore; null = not paused.
  pausedReason: varchar("paused_reason", { length: 16 }).$type<PauseReason>(),
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  // Q113: due 15 minutes after the latest change, at most an hour after the first. Not in the
  // UI; the end-to-end test shortens them.
  quietSeconds: integer("quiet_seconds").default(900).notNull(),
  maxWaitSeconds: integer("max_wait_seconds").default(3600).notNull(),
  // Who last changed the settings (log rows of automatic sends name them).
  changedById: uuid("changed_by_id").references(() => users.id, { onDelete: "set null" }),
  changedAt: timestamp("changed_at", { withTimezone: true }),
  // Connection backoff when OpenEMR can't be reached: no sending before retry_at.
  retryAt: timestamp("retry_at", { withTimezone: true }),
  failures: integer("failures").default(0).notNull(),
  // Q118: paused or unreachable since; when the one notice of this episode went out.
  stuckSince: timestamp("stuck_since", { withTimezone: true }),
  stuckNotifiedAt: timestamp("stuck_notified_at", { withTimezone: true }),
  // Every change up to here has been seen by the scan.
  scannedUntil: timestamp("scanned_until", { withTimezone: true }),
  // A tick holds the row until this time (one tick at a time).
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  lastTickAt: timestamp("last_tick_at", { withTimezone: true }),
  // The notifications server's last tick (an admin page's ticks don't move it).
  tickerSeenAt: timestamp("ticker_seen_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Patients waiting to be sent automatically, and each one's latest outcome (Phase 6): one row
 * per patient and connection, found by a scan of the watched tables' updated_at
 * (lib/fhir/autosend/tables.ts). Server-only, not in backups (the scan rebuilds it). No patient
 * content: results are the content-free per-patient send report.
 */
export const fhirOutbox = pgTable(
  "fhir_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .references(() => fhirConnections.id, { onDelete: "cascade" })
      .notNull(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    // waiting, sent, needs_attention, not_ready, from_file, failed
    state: varchar("state", { length: 24 }).$type<OutboxState>().default("waiting").notNull(),
    // Oldest unsent change (for the one-hour cap and "oldest waiting"), newest change seen.
    firstChangedAt: timestamp("first_changed_at", { withTimezone: true }).notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
    // When it may be sent: end of the quiet period, or a retry time.
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    // Unexpected errors in a row.
    attempts: integer("attempts").default(0).notNull(),
    // Patient lock shared by automatic sending and manual send steps; who holds it
    // ("auto" or "job:<id>").
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lockedBy: varchar("locked_by", { length: 48 }),
    // Changes up to this time are in OpenEMR (the last finished send's load time).
    sentThrough: timestamp("sent_through", { withTimezone: true }),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    // auto, manual
    lastSource: varchar("last_source", { length: 16 }).$type<SendSource>(),
    // The last send's content-free report (lib/fhir/jobs/types.ts → SendPatientReport).
    lastResult: jsonb("last_result").$type<Record<string, unknown>>(),
    // Short, content-free error class or message.
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("fhir_outbox_connection_patient_unique").on(t.connectionId, t.patientId),
    index("fhir_outbox_due_idx").on(t.connectionId, t.state, t.dueAt),
    index("fhir_outbox_patient_idx").on(t.patientId),
  ],
);

export type FhirAutoSendRow = typeof fhirAutoSend.$inferSelect;
export type NewFhirAutoSendRow = typeof fhirAutoSend.$inferInsert;
export type FhirOutboxRow = typeof fhirOutbox.$inferSelect;
export type NewFhirOutboxRow = typeof fhirOutbox.$inferInsert;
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
