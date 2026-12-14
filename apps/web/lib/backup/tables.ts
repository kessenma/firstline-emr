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

/**
 * Data exchange tables (OpenEMR compatibility). `external_identifiers` and
 * `imported_practitioners` keep re-imports and sends matching after a restore; `fhir_jobs` and
 * `data_exchange_log` keep the history. Uploaded files are not in a backup (only their keys).
 * `fhir_connections` is left out on purpose: a restore must not reconnect to a server chosen
 * long ago, and its secrets are encrypted with this install's key.
 */
export const SERVER_ONLY_BACKUP_TABLES = [
  "external_identifiers",
  "imported_practitioners",
  "fhir_jobs",
  "data_exchange_log",
  // One row per prescribed drug (OpenEMR plan, Phase 4; server-only, Q71). Restore is to rebuild
  // it from rx_orders.prescriptions when a backup lacks it (P4-A).
  "rx_order_items",
] as const;

/** Tables a server backup of this mode holds, and a restore of this mode accepts. */
export function backupTablesFor(mode: BackupMode | string | null | undefined): string[] {
  const base =
    mode === "full_migration"
      ? (FULL_MIGRATION_TABLES as readonly string[])
      : (CLINICAL_BACKUP_TABLES as readonly string[]);
  return [...base, ...SERVER_ONLY_BACKUP_TABLES];
}
