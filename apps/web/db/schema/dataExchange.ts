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
  bigserial,
  doublePrecision,
  primaryKey,
  smallint,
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
import type { ApiInteraction, PatientScope } from "../../lib/fhir/api/types";
import type { CliScope } from "@firstline/shared/cli";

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
    // The API client that acted (Phase 7), or whose registration an admin changed.
    apiClientId: uuid("api_client_id").references(() => fhirApiClients.id, { onDelete: "set null" }),
    // The command-line key a run came through (Phase 8, CD9); the user is still user_id.
    cliKeyId: uuid("cli_key_id").references(() => cliKeys.id, { onDelete: "set null" }),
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
  // Phase 7: a bulk export started by an API client, stepped by its status polls.
  "api_export",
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
    // The API client that started an api_export job (Phase 7).
    apiClientId: uuid("api_client_id").references(() => fhirApiClients.id, { onDelete: "set null" }),
    // The command-line key that started it (Phase 8, CD9); created_by_id is the key's admin.
    cliKeyId: uuid("cli_key_id").references(() => cliKeys.id, { onDelete: "set null" }),
    // When the CLI handed this job to the admins and the notice went out (CD16); once per job.
    adminNoticeAt: timestamp("admin_notice_at", { withTimezone: true }),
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
    index("fhir_jobs_api_client_idx").on(t.apiClientId, t.status),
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
  // The telegram-bots container's last tick (an admin page's ticks don't move it).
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

// ── Read-only FHIR API (OpenEMR plan, Phase 7; shapes in lib/fhir/api/types.ts) ──
// None of these is in backups (Phase 7 → RD14, RD22) or synced to phones.

/**
 * Another system allowed to read Firstline over the FHIR API (SMART Backend Services). Holds only
 * its public key set (pasted, or the URL it is published at); never a secret. Revoked rows stay
 * so the log still reads; they can't be re-enabled.
 */
export const fhirApiClients = pgTable(
  "fhir_api_clients",
  {
    // Also the client_id the system uses.
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    // Who runs it (free text, shown to admins).
    contact: text("contact"),
    // The pasted public key set (JWKS), or null when jwks_url is used.
    jwks: jsonb("jwks").$type<{ keys: Array<Record<string, unknown>> }>(),
    jwksUrl: text("jwks_url"),
    // The admin said the key set URL is on the organization's private network (D12).
    allowPrivateAddress: boolean("allow_private_address").default(false).notNull(),
    // FHIR resource types it may read (Q132).
    resourceTypes: text("resource_types").array().default(sql`'{}'::text[]`).notNull(),
    bulkAllowed: boolean("bulk_allowed").default(true).notNull(),
    // all, missions (Q131)
    patientScope: varchar("patient_scope", { length: 16 }).$type<PatientScope>().default("missions").notNull(),
    missionIds: jsonb("mission_ids").$type<string[]>().default(sql`'[]'::jsonb`).notNull(),
    // Request budget (RD12): tokens left and when they were last counted.
    rateTokens: doublePrecision("rate_tokens").default(60).notNull(),
    rateAt: timestamp("rate_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedById: uuid("revoked_by_id").references(() => users.id, { onDelete: "set null" }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    lastTokenAt: timestamp("last_token_at", { withTimezone: true }),
  },
  (t) => [
    check("fhir_api_clients_one_key_source", sql`(${t.jwks} IS NULL) <> (${t.jwksUrl} IS NULL)`),
    check("fhir_api_clients_patient_scope", sql`${t.patientScope} IN ('all', 'missions')`),
  ],
);

/** Access tokens handed out by the token route: only their SHA-256 is kept (RD3). */
export const fhirApiTokens = pgTable(
  "fhir_api_tokens",
  {
    // SHA-256 of the token, hex.
    tokenHash: text("token_hash").primaryKey(),
    clientId: uuid("client_id")
      .references(() => fhirApiClients.id, { onDelete: "cascade" })
      .notNull(),
    // Granted scopes, space-separated, in the words the client asked (RD16).
    scopes: text("scopes").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("fhir_api_tokens_client_idx").on(t.clientId, t.createdAt),
    index("fhir_api_tokens_expires_idx").on(t.expiresAt),
  ],
);

/** Signed-assertion ids already used, so a replayed assertion is refused (RD5). */
export const fhirApiAssertions = pgTable(
  "fhir_api_assertions",
  {
    clientId: uuid("client_id")
      .references(() => fhirApiClients.id, { onDelete: "cascade" })
      .notNull(),
    jti: text("jti").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.jti] }),
    index("fhir_api_assertions_expires_idx").on(t.expiresAt),
  ],
);

/** Requests per client, hour, interaction and resource type (RD13). No patient ids. */
export const fhirApiUsage = pgTable(
  "fhir_api_usage",
  {
    clientId: uuid("client_id")
      .references(() => fhirApiClients.id, { onDelete: "cascade" })
      .notNull(),
    hour: timestamp("hour", { withTimezone: true }).notNull(),
    interaction: varchar("interaction", { length: 16 }).$type<ApiInteraction>().notNull(),
    // FHIR resource type, or "-" for interactions without one (token, status).
    resourceType: varchar("resource_type", { length: 64 }).default("-").notNull(),
    requests: integer("requests").default(0).notNull(),
    resources: integer("resources").default(0).notNull(),
    // Refused requests by reason (scope, rate, not_found, bad_request).
    refused: jsonb("refused").$type<Record<string, number>>().default(sql`'{}'::jsonb`).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.hour, t.interaction, t.resourceType] }),
    index("fhir_api_usage_hour_idx").on(t.hour),
  ],
);

/**
 * One row per resource the API served that was deleted outright (Q134; Phase 7 → RD18): what,
 * whose, which mission, when. No content and no foreign keys (the rows are gone). Written in the
 * deleting transaction by lib/fhir/api/deletions.ts; kept DELETION_KEEP_DAYS.
 */
export const fhirDeletedResources = pgTable(
  "fhir_deleted_resources",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    resourceType: varchar("resource_type", { length: 64 }).notNull(),
    resourceId: text("resource_id").notNull(),
    // Null for resources that belong to no patient (Location).
    patientId: uuid("patient_id"),
    // The patient's mission when deleted, or the mission itself for its Location.
    missionId: uuid("mission_id"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("fhir_deleted_resources_deleted_idx").on(t.deletedAt),
    index("fhir_deleted_resources_mission_idx").on(t.missionId, t.deletedAt),
    index("fhir_deleted_resources_resource_idx").on(t.resourceType, t.resourceId),
  ],
);

// ── Command-line keys (OpenEMR plan, Phase 8 → Data model) ──
// None of these is in backups (a restore must not bring back a revoked key; lib/backup/tables.ts)
// or synced to phones.

/**
 * A key the `firstline` command uses to act as one admin (CD3–CD6). Made in Data exchange with a
 * one-time pairing code; once paired it holds only the public key. Revoked rows stay listed.
 */
export const cliKeys = pgTable(
  "cli_keys",
  {
    // Also the assertion's iss/sub.
    id: uuid("id").primaryKey().defaultRandom(),
    // The admin the key acts as; their keys go when the account is deleted.
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    // Shown in lists and logs ("backup host").
    name: text("name").notNull(),
    scopes: text("scopes").array().$type<CliScope[]>().default(sql`'{}'::text[]`).notNull(),
    // The ES384 public key (JWK) and its SHA-256 fingerprint; null until paired.
    publicJwk: jsonb("public_jwk").$type<Record<string, unknown>>(),
    fingerprint: text("fingerprint"),
    // The pairing code: a short handle naming the key and a hash of its secret. Cleared once
    // paired; the code dies after its time or PAIR_CODE.maxFailures wrong secrets.
    pairHandle: varchar("pair_handle", { length: 8 }),
    pairSecretHash: text("pair_secret_hash"),
    pairExpiresAt: timestamp("pair_expires_at", { withTimezone: true }),
    pairFailures: integer("pair_failures").default(0).notNull(),
    // Required (Q144): 30, 90 or 365 days from creation.
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    // The last expiry notice sent to admins: 0 none, 1 = 7 days, 2 = 3 days, 3 = 24 hours,
    // 4 = expired (CD15). Raised with `WHERE expiry_notice_stage < n`, so each goes out once.
    expiryNoticeStage: smallint("expiry_notice_stage").default(0).notNull(),
    // Token budget per key (Phase 7 RD12 style): tokens left and when they were last counted.
    rateTokens: doublePrecision("rate_tokens").default(30).notNull(),
    rateAt: timestamp("rate_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    pairedAt: timestamp("paired_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    // The address of the last token request, as the reverse proxy reports it (CD18, Q149).
    lastUsedIp: text("last_used_ip"),
    lastCliVersion: varchar("last_cli_version", { length: 32 }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedById: uuid("revoked_by_id").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    index("cli_keys_user_idx").on(t.userId),
    uniqueIndex("cli_keys_pair_handle_unique").on(t.pairHandle),
    index("cli_keys_expires_idx").on(t.expiresAt),
    check("cli_keys_scopes_known", sql`${t.scopes} <@ ARRAY['export', 'import', 'openemr', 'api-clients', 'notices:send']::text[]`),
    check("cli_keys_expiry_notice_stage", sql`${t.expiryNoticeStage} BETWEEN 0 AND 4`),
  ],
);

/** CLI access tokens (`flc_…`, 300 s): only their SHA-256 is kept (CD4). */
export const cliTokens = pgTable(
  "cli_tokens",
  {
    // SHA-256 of the token, hex.
    tokenHash: text("token_hash").primaryKey(),
    keyId: uuid("key_id")
      .references(() => cliKeys.id, { onDelete: "cascade" })
      .notNull(),
    // The key's scopes when the token was made; the key row is still read on every request.
    scopes: text("scopes").array().$type<CliScope[]>().default(sql`'{}'::text[]`).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("cli_tokens_key_idx").on(t.keyId, t.createdAt),
    index("cli_tokens_expires_idx").on(t.expiresAt),
  ],
);

/** Assertion ids already used, so a replayed assertion is refused (CD4). */
export const cliAssertions = pgTable(
  "cli_assertions",
  {
    keyId: uuid("key_id")
      .references(() => cliKeys.id, { onDelete: "cascade" })
      .notNull(),
    jti: text("jti").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.keyId, t.jti] }),
    index("cli_assertions_expires_idx").on(t.expiresAt),
  ],
);

export type CliKeyRow = typeof cliKeys.$inferSelect;
export type NewCliKeyRow = typeof cliKeys.$inferInsert;
export type CliTokenRow = typeof cliTokens.$inferSelect;
export type FhirApiClientRow = typeof fhirApiClients.$inferSelect;
export type NewFhirApiClientRow = typeof fhirApiClients.$inferInsert;
export type FhirApiTokenRow = typeof fhirApiTokens.$inferSelect;
export type FhirApiUsageRow = typeof fhirApiUsage.$inferSelect;
export type FhirDeletedResourceRow = typeof fhirDeletedResources.$inferSelect;
export type NewFhirDeletedResourceRow = typeof fhirDeletedResources.$inferInsert;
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
