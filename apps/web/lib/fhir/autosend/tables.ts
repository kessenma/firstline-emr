// lib/fhir/autosend/tables.ts
// What counts as a change for automatic sending (Phase 6, AD2): the tables send reads, watched
// through their `updated_at`, each with its patient column. The scan (P6-A) runs one query per
// table: patient ids with `updated_at` after `scanFrom(...)`, plus the table's own filter.
//
// Why a scan of `updated_at` and not database triggers or hooks in every write path:
// - send already decides "unchanged" by comparing `updated_at` with the link's last_synced_at
//   (send/plan.ts), so the scan finds exactly what a manual send would send;
// - it covers every writer (web routes, phone uploads, imports, webhooks, future routes) without
//   touching them; hooks would mean 63 write calls in 30 files and a silent miss for the next one;
// - triggers would also fire inside import and restore: imported rows would read as "changed
//   here" and restored rows would lose their times.
// Removals: rows marked entered in error are updates and are seen. A row deleted outright isn't
// (a note deleted after it was sent leaves nothing in OpenEMR, Q119); a removed prescription line
// changes its order's `updated_at`. Deleting a patient deletes its queue row (cascade).

import type { SQL } from "drizzle-orm";
import { eq, getTableName } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import {
  medOrders,
  notes,
  patientEncounters,
  patientListItems,
  patientObservations,
  patients,
  rxOrderItems,
  rxOrders,
} from "@/db/schema";

export interface ChangeTable {
  /** The table's SQL name. */
  name: string;
  table: PgTable;
  /** The column holding the patient's id (`patients.id` for the patient row itself). */
  patientId: PgColumn;
  updatedAt: PgColumn;
  /** Rows that count, when not all do (notes: only finished ones; drafts are never sent). */
  where?: () => SQL;
}

function watched(table: PgTable, patientId: PgColumn, updatedAt: PgColumn, where?: () => SQL): ChangeTable {
  return { name: getTableName(table), table, patientId, updatedAt, where };
}

/** The 8 watched tables. Every one has an index on `updated_at` (baseline test). */
export const CHANGE_TABLES: readonly ChangeTable[] = [
  watched(patients, patients.id, patients.updatedAt),
  watched(patientListItems, patientListItems.patientId, patientListItems.updatedAt),
  watched(notes, notes.patientId, notes.updatedAt, () => eq(notes.draft, false)),
  watched(medOrders, medOrders.patientId, medOrders.updatedAt),
  watched(rxOrders, rxOrders.patientId, rxOrders.updatedAt),
  watched(rxOrderItems, rxOrderItems.patientId, rxOrderItems.updatedAt),
  watched(patientEncounters, patientEncounters.patientId, patientEncounters.updatedAt),
  watched(patientObservations, patientObservations.patientId, patientObservations.updatedAt),
];

/** Tables send reads that are not watched, and why. */
export const NOT_WATCHED: Readonly<Record<string, string>> = {
  patient_care_team: "Send only reports the care team as not sent; a change there sends nothing new",
};
