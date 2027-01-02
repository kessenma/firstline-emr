// apps/web/lib/backup/tables.ts
// Which tables a server backup holds, and which a restore accepts.
//
// The shared lists (CLINICAL_BACKUP_TABLES, FULL_MIGRATION_TABLES) are also what the phone
// backs up from its local database. Server-only tables are added here instead, so a phone never
// lists tables it doesn't have and an older server never sees their names from a phone.

import {
  CLINICAL_BACKUP_TABLES,
  FULL_MIGRATION_TABLES,
  type BackupMode,
} from "@firstline/shared/admin";

/** The anesthesia record's tables, parents first (ANESTHESIA_TABLE_ORDER in the shared package). */
export const ANESTHESIA_BACKUP_TABLES = [
  "drug_list",
  "case_templates",
  "la_limit_tables",
  "surgical_cases",
  "case_staff",
  "anesthesia_assessments",
  "case_events",
  "case_doses",
  "case_fluids",
  "case_readings",
  "case_checklist",
  "case_controlled_drugs",
  // Round 2 (docs/features/anesthesia/round-2/contract.md): drips and the handoff after a case,
  // entry tables like the six above.
  "case_infusion_steps",
  "case_handoffs",
] as const;

/**
 * Anesthesia round 2, the tables that are not entries of a case, parents first: a mission's
 * Anesthesia settings, requests for anesthesia with their history, the history of the two lists
 * a lead may change, and the drugs sheet of a mission with its history.
 */
export const ANESTHESIA_ROUND2_BACKUP_TABLES = [
  "mission_anesthesia_settings",
  "anesthesia_requests",
  "anesthesia_request_events",
  "anesthesia_list_changes",
  "mission_drug_sheet_rows",
  "mission_drug_sheet_changes",
] as const;

/** My cases (docs/features/my-cases/contract.md), parents first. */
export const MY_CASES_BACKUP_TABLES = [
  "mission_case_settings",
  "mission_roles",
  "mission_local_staff",
  "case_assignments",
  "case_calls",
  "case_list_drafts",
  "case_list_publications",
  // Round 2: room teams (after mission_local_staff) and mission membership.
  "case_room_teams",
  "team_members",
] as const;

/** The patient portal's backed-up tables, parents first. */
export const PATIENT_PORTAL_BACKUP_TABLES = [
  "portal_settings",
  "portal_mission_settings",
  "portal_notice_texts",
  "portal_patient_state",
  "chart_changes",
] as const;

/**
 * Data exchange tables (OpenEMR compatibility). `external_identifiers` and
 * `imported_practitioners` keep re-imports and sends matching after a restore; `fhir_jobs` and
 * `data_exchange_log` keep the history. Uploaded files are not in a backup (only their keys).
 * `fhir_connections` is left out on purpose: a restore must not reconnect to a server chosen
 * long ago, and its secrets are encrypted with this install's key. So are `fhir_auto_send` and
 * `fhir_outbox` (automatic sending, Phase 6): a restore must not turn sending on, and the queue
 * is rebuilt by the change scan. A restore pauses automatic sending instead (Q117).
 *
 * The read-only FHIR API's tables (Phase 7) are left out too: `fhir_api_clients` (a restore must
 * not bring back a client revoked since; on a new server the admin registers clients again with
 * the same keys), `fhir_api_tokens` and `fhir_api_assertions` (short-lived), `fhir_api_usage`
 * (counts only) and `fhir_deleted_resources` (deletion records; a `_since` export from before a
 * restore sends everything anyway). For the same reason `api_client_id` on `fhir_jobs` and
 * `data_exchange_log` is not in their column maps: a restored row has no client.
 *
 * Command-line keys (Phase 8) are left out the same way: `cli_keys` (a restore must not bring
 * back a key revoked since, and on a new server the admin pairs again), `cli_tokens` and
 * `cli_assertions` (short-lived). `cli_key_id` on `fhir_jobs` and `data_exchange_log` is not in
 * their column maps either (a restored row has no key), nor is `fhir_jobs.admin_notice_at` (a
 * notice already sent; a restored waiting job is not announced again). A destructive restore
 * that includes `users` truncates it with CASCADE, which also empties `cli_keys` (and with it
 * the tokens and assertions): every key must be paired again after such a restore.
 *
 * Temporary test accounts (`test_accounts`, lib/testAccounts) are left out as well: the table
 * says which accounts are test accounts and when they run out, and a restore must not bring
 * that back. A test account that arrives with `users` therefore has no row here and is refused
 * at sign-in by its e-mail (lib/testAccounts/gate.ts).
 *
 * Staff sessions (`staff_sessions`, lib/sessions/) are left out of every mode: a restore starts
 * with no sessions, so everyone signs in again. The same CASCADE empties them with `users`.
 */
export const SERVER_ONLY_BACKUP_TABLES = [
  "external_identifiers",
  "imported_practitioners",
  "fhir_jobs",
  "data_exchange_log",
  // One row per prescribed drug (OpenEMR plan, Phase 4; server-only, Q71). Restore is to rebuild
  // it from rx_orders.prescriptions when a backup lacks it (P4-A).
  "rx_order_items",
  // The anesthesia record (docs/features/anesthesia/contract.md): cases, what was charted on
  // them, the assessment before, and the organization's templates, drug list and choice of limit
  // table. Here and not in the shared lists until phones hold these tables. `org_feature_flags`
  // is left out on purpose: a restore must not switch a beta feature on; an admin does.
  ...ANESTHESIA_BACKUP_TABLES,
  // Clearance marks given by hand (anesthesia plan D16). They go with their patient, like the
  // record above; the organization's setting itself is a column of `organization_profile`.
  "patient_clearances",
  // My cases: each mission's case settings, markers and local staff, the plan's people, calls,
  // drafts and what was published. Server-only like the anesthesia record they plan.
  ...MY_CASES_BACKUP_TABLES,
  // Anesthesia round 2: the mission's settings, requests, the drugs sheet and the three
  // histories. Server-only like the record; the switch that lets leads edit two lists is a
  // column of `organization_profile`.
  ...ANESTHESIA_ROUND2_BACKUP_TABLES,
  // The specialty catalogue (fields and the specialties under them, with the `unsorted` ones
  // made for names that match nothing). What each person and patient holds is NOT here: the
  // database makes those rows from users.doctor_specialty and patients.specialties, which the
  // backup has, as they land and once more at the end of every restore.
  "specialty_fields",
  "specialties",
  // Organization modules (docs/features/org-modules/README.md, D2): the switches an admin set
  // (Surgery and theatre off for a telehealth organization). Restored, unlike `org_feature_flags`
  // above: a module switch hides or shows parts of the app the organization already chose, and
  // a server restored without it would show surgery to a telehealth organization. A Beta switch
  // turns on a feature still being tried, so it stays an admin's act after a restore. The preset
  // itself is a column of `organization_profile`. Ids are worked out from the module key, so a
  // switch lands on the same module's row on any server.
  "org_modules",
  // The kinds of care provider (db/schema/providerKinds.ts): built-in rows, the same on every
  // server. In the backup so that a person's kind finds its row on a server whose release has
  // fewer kinds; a restore adds rows and never empties this table (restoreService.ts).
  "provider_kinds",
  // The patient portal (docs/features/patient-portal, README → Data model): the organization's
  // and each mission's settings, admins' own notice texts, each patient's choice and doorbell
  // state, and the chart change record. Sign-ins, sign-in links, pairings, code attempts, bot
  // notices and message routes are never backed up (short-lived or derivable).
  // Links to accounts (`updated_by`, `actor_user_id`) are not in the column maps: a clinical
  // backup carries no accounts, and `actor_name` keeps who made a change.
  ...PATIENT_PORTAL_BACKUP_TABLES,
  // MedGemma's record of suggestions (docs/features/medgemma, D8): patient data, so it goes with
  // its patient. `medgemma_settings` is left out on purpose: where a model runs belongs to one
  // server, and a restore must not point batches at another.
  "medgemma_suggestions",
] as const;

/**
 * Tables a server backup of this mode holds, and a restore of this mode accepts. Anything but
 * "full_migration" (also a value read from a file that isn't text) is a clinical backup.
 */
export function backupTablesFor(mode: BackupMode | string | null | undefined | unknown): string[] {
  const base =
    mode === "full_migration"
      ? (FULL_MIGRATION_TABLES as readonly string[])
      : (CLINICAL_BACKUP_TABLES as readonly string[]);
  return [...base, ...SERVER_ONLY_BACKUP_TABLES];
}

/**
 * Splits table names into the ones this mode accepts and the ones it doesn't know. Routes keep
 * the first and ignore the rest instead of refusing the request: a phone or a backup made by a
 * newer release can name tables this server doesn't have yet (Phase 4 added visits to the
 * phone's list), and those rows have nowhere to go here anyway.
 */
export function splitBackupTables<T>(
  items: readonly T[],
  mode: BackupMode | string | null | undefined,
  nameOf: (item: T) => string = (item) => String(item),
): { known: T[]; ignored: string[] } {
  const allowed = new Set(backupTablesFor(mode));
  const known: T[] = [];
  const ignored: string[] = [];
  for (const item of items) {
    const name = nameOf(item);
    if (allowed.has(name)) known.push(item);
    else ignored.push(name);
  }
  return { known, ignored };
}
