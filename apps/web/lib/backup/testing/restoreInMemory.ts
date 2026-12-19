// apps/web/lib/backup/testing/restoreInMemory.ts
// The restore as it was before backups were read as streams: the whole backup
// parsed into memory, then each table mapped and written (the openemr branch's
// version: record numbers, list rows from old history text, prescription lines,
// visits and calls). Kept unchanged (apart from the names below and the import
// paths) only as the reference the streaming restore is compared with in
// restoreStream.db.test.ts. Not used by the app.

import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getPool } from "@/db/connection";
import { patientEncounters, videoCallSessions } from "@/db/schema";
import { refreshSummaries } from "@/lib/clinical/listItems";
import { pauseAfterRestore } from "@/lib/fhir/autosend/pauses";
import { afterRestoreApiExports, beforeRestoreApiExports } from "@/lib/fhir/api/bulk/restore";
import { writeRxItems } from "@/lib/rx/items";
import { TABLE_COLUMN_MAPS, TABLE_RESTORE_ORDER } from "../columnMaps";
import type { ConflictStrategy, RestoreTableResult } from "@firstline/shared/admin";

const BATCH_SIZE = 100;

/** Result row for list items made from old history text after the restore (OpenEMR plan, F12). */
const LIST_ITEMS_FROM_TEXT = "patient_list_items (from old history text)";

/** Result row for prescription lines rebuilt from `rx_orders.prescriptions` after the restore. */
const RX_ITEMS_FROM_JSON = "rx_order_items (from prescriptions)";

const MRN_UNIQUE_CONSTRAINT = "patients_mrn_unique";

/** The pg Pool instance itself (pg-pool's bookkeeping needs the real instance as `this`). */
function pg() {
  return getPool();
}

interface BackupData {
  version: number;
  tables: Record<
    string,
    {
      columns: string[];
      records: Record<string, any>[];
    }
  >;
}

interface RestoreOptions {
  backupData: BackupData;
  selectedTables: string[];
  conflictStrategy: ConflictStrategy;
  /** If true, TRUNCATE selected tables (reverse FK order) before inserting. */
  destructive?: boolean;
}

/**
 * A record number from a backup: a positive whole number, or undefined (none, so the patient gets
 * the next number from the sequence).
 */
function normalizeMrn(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(String(value).trim());
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/**
 * Map a single record from PowerSync snake_case → Drizzle camelCase,
 * parsing JSON columns as needed.
 */
function mapRecord(
  record: Record<string, any>,
  tableName: string,
): Record<string, any> | null {
  const tableMap = TABLE_COLUMN_MAPS[tableName];
  if (!tableMap) return null;

  const mapped: Record<string, any> = {};

  for (const [psCol, value] of Object.entries(record)) {
    const drizzleCol = tableMap.columns[psCol];
    if (!drizzleCol) continue; // Column not in mapping — skip

    let finalValue = value;

    // Parse JSON text → object for json() columns
    if (
      tableMap.jsonColumns.includes(drizzleCol) &&
      typeof value === "string"
    ) {
      try {
        finalValue = JSON.parse(value);
      } catch {
        // Keep as-is if it's not valid JSON (might already be parsed or null)
      }
    }

    // Convert PowerSync integer booleans (0/1) to actual booleans
    if (typeof value === "number" && (value === 0 || value === 1)) {
      // Check if this looks like a boolean field
      const booleanPrefixes = [
        "is_",
        "has_",
        "draft",
        "submitted",
        "authorized",
        "read",
        "is_translated",
        "skip_edit_record",
        "email_sent",
        "credential_backed_up",
      ];
      const lowerPsCol = psCol.toLowerCase();
      if (booleanPrefixes.some((p) => lowerPsCol.startsWith(p) || lowerPsCol === p)) {
        finalValue = value === 1;
      }
    }

    // Handle null/undefined
    if (finalValue === undefined) {
      finalValue = null;
    }

    mapped[drizzleCol] = finalValue;
  }

  // Must have an id
  if (!mapped.id) return null;

  // node-postgres sends a JS array as a Postgres array literal ("{...}"), which a json column
  // refuses. Send parsed JSON arrays back as JSON text; Postgres casts it on insert.
  for (const col of tableMap.jsonColumns) {
    if (Array.isArray(mapped[col])) mapped[col] = JSON.stringify(mapped[col]);
  }

  // A patient keeps the record number from the backup when it has one. Without one (a backup
  // made before record numbers existed, or a phone backup) the column is left out so the
  // database default hands out the next number; a null would leave the patient without one.
  if (tableName === "patients" && "mrn" in mapped) {
    const mrn = normalizeMrn(mapped.mrn);
    if (mrn === undefined) delete mapped.mrn;
    else mapped.mrn = mrn;
  }

  return mapped;
}

/**
 * Build the raw SQL for a batch upsert with the given conflict strategy. Every record must have
 * the same keys (see `groupByColumns`): a column missing from the records is left out, so it
 * gets its default on insert and keeps its current value on update.
 */
function buildUpsertSQL(
  tableName: string,
  records: Record<string, any>[],
  conflictStrategy: ConflictStrategy,
): { query: string; values: any[] } | null {
  if (records.length === 0) return null;

  // Use the actual DB table name (snake_case)
  const columns = Object.keys(records[0]);
  const colList = columns.map((c) => `"${camelToSnake(c)}"`).join(", ");

  // Build values placeholders
  const values: any[] = [];
  const rowPlaceholders: string[] = [];

  for (const record of records) {
    const placeholders: string[] = [];
    for (const col of columns) {
      values.push(record[col]);
      placeholders.push(`$${values.length}`);
    }
    rowPlaceholders.push(`(${placeholders.join(", ")})`);
  }

  const keep = new Set(KEEP_ON_UPDATE[tableName] ?? []);
  const updatable = columns.filter((c) => c !== "id" && !keep.has(c));
  let onConflict: string;
  switch (conflictStrategy) {
    case "skip":
      onConflict = "ON CONFLICT (id) DO NOTHING";
      break;
    case "overwrite": {
      const updateCols = updatable
        .map((c) => `"${camelToSnake(c)}" = EXCLUDED."${camelToSnake(c)}"`)
        .join(", ");
      onConflict = updateCols
        ? `ON CONFLICT (id) DO UPDATE SET ${updateCols}`
        : "ON CONFLICT (id) DO NOTHING";
      break;
    }
    case "newer_wins": {
      const updateCols = updatable
        .map((c) => `"${camelToSnake(c)}" = EXCLUDED."${camelToSnake(c)}"`)
        .join(", ");
      // Only update if backup record is newer (based on updated_at or created_at)
      const timeCol = columns.includes("updatedAt")
        ? "updated_at"
        : columns.includes("createdAt")
          ? "created_at"
          : null;
      if (updateCols && timeCol) {
        onConflict = `ON CONFLICT (id) DO UPDATE SET ${updateCols} WHERE EXCLUDED."${timeCol}" > "${tableName}"."${timeCol}"`;
      } else {
        onConflict = updateCols
          ? `ON CONFLICT (id) DO UPDATE SET ${updateCols}`
          : "ON CONFLICT (id) DO NOTHING";
      }
      break;
    }
  }

  const query = `INSERT INTO "${tableName}" (${colList}) VALUES ${rowPlaceholders.join(", ")} ${onConflict}`;

  return { query, values };
}

/** Convert camelCase to snake_case */
function camelToSnake(str: string): string {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

/**
 * Splits records into groups with the same set of keys, in order of first appearance, so each
 * upsert names exactly the columns its records carry.
 */
function groupByColumns(records: Record<string, any>[]): Record<string, any>[][] {
  const groups = new Map<string, Record<string, any>[]>();
  for (const record of records) {
    const key = Object.keys(record).sort().join(",");
    const group = groups.get(key);
    if (group) group.push(record);
    else groups.set(key, [record]);
  }
  return [...groups.values()];
}

function isMrnConflict(error: any): boolean {
  return error?.code === "23505" && error?.constraint === MRN_UNIQUE_CONSTRAINT;
}

/** Milliseconds of a backup timestamp (ISO, or Postgres text such as `2026-12-07 02:51:31-05`). */
function timestampMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value !== "string" || value === "") return Number.POSITIVE_INFINITY;
  let ms = Date.parse(value);
  if (Number.isNaN(ms)) ms = Date.parse(value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
}

/** Records by `createdAt`, then id (records without a time last). */
function sortByCreation(records: Record<string, any>[]): Record<string, any>[] {
  return [...records].sort(
    (a, b) =>
      timestampMs(a.createdAt) - timestampMs(b.createdAt) ||
      String(a.id).localeCompare(String(b.id)),
  );
}

/**
 * Moves the record-number sequence past every number in use, so patients created after a
 * restore never collide with a restored number. Never moves it backwards.
 */
async function bumpMrnSequence(): Promise<void> {
  try {
    await pg().query(
      `SELECT setval('patients_mrn_seq', GREATEST(
         COALESCE((SELECT max("mrn") FROM "patients"), 0),
         (SELECT CASE WHEN is_called THEN last_value ELSE last_value - 1 END FROM patients_mrn_seq)
       ) + 1, false)`,
    );
  } catch (err: any) {
    console.warn("Could not move the record-number sequence:", err.message);
  }
}

/** Restarts record numbers at 1 when no patient exists (after a destructive restore's TRUNCATE). */
async function resetMrnSequenceIfEmpty(): Promise<void> {
  try {
    await pg().query(
      `SELECT setval('patients_mrn_seq', 1, false) WHERE NOT EXISTS (SELECT 1 FROM "patients")`,
    );
  } catch (err: any) {
    console.warn("Could not reset the record-number sequence:", err.message);
  }
}

/**
 * A patient already on this server keeps its record number when the backup has none: the
 * number is filled in from the database, so the upsert neither changes it nor draws a new one.
 */
async function keepCurrentMrns(records: Record<string, any>[]): Promise<void> {
  const ids = records.filter((r) => !("mrn" in r)).map((r) => r.id);
  if (ids.length === 0) return;
  const { rows } = await pg().query(
    `SELECT "id", "mrn" FROM "patients" WHERE "id" = ANY($1::uuid[]) AND "mrn" IS NOT NULL`,
    [ids],
  );
  const current = new Map<string, number>(rows.map((r: { id: string; mrn: number }) => [r.id, r.mrn]));
  for (const r of records) {
    if (!("mrn" in r) && current.has(r.id)) r.mrn = current.get(r.id);
  }
}

/**
 * `recorded_by_id` points at a user. A clinical backup carries no users, so on another server
 * the user may not exist: keep the name snapshot and drop the link instead of failing the row.
 */
async function dropUnknownRecorders(records: Record<string, any>[]): Promise<void> {
  const ids = [...new Set(records.map((r) => r.recordedById).filter((v) => typeof v === "string"))];
  if (ids.length === 0) return;
  const { rows } = await pg().query(`SELECT "id" FROM "users" WHERE "id" = ANY($1::uuid[])`, [ids]);
  const known = new Set(rows.map((r: { id: string }) => r.id));
  for (const r of records) {
    if (typeof r.recordedById === "string" && !known.has(r.recordedById)) r.recordedById = null;
  }
}

/**
 * Clears `field` on records whose value names no row of `table` (a link to something the backup
 * doesn't carry, or that wasn't selected), so the row is kept without the link instead of
 * failing on the foreign key.
 */
async function dropUnknownLinks(
  records: Record<string, any>[],
  field: string,
  table: string,
): Promise<void> {
  const ids = [...new Set(records.map((r) => r[field]).filter((v) => typeof v === "string"))];
  if (ids.length === 0) return;
  const { rows } = await pg().query(`SELECT "id" FROM "${table}" WHERE "id" = ANY($1::uuid[])`, [ids]);
  const known = new Set(rows.map((r: { id: string }) => r.id));
  for (const r of records) {
    if (typeof r[field] === "string" && !known.has(r[field])) r[field] = null;
  }
}

/**
 * A visit keeps its call link only when the call is on this server and no other visit holds it
 * (one visit per call). Calls are restored before visits (Q83); a backup without them (older
 * backups, or the table not selected) leaves the visit without its call.
 */
async function dropUnavailableCalls(records: Record<string, any>[]): Promise<void> {
  await dropUnknownLinks(records, "videoCallSessionId", "video_call_sessions");
  const calls = [...new Set(records.map((r) => r.videoCallSessionId).filter((v) => typeof v === "string"))];
  if (calls.length === 0) return;
  const { rows } = await pg().query(
    `SELECT "id", "video_call_session_id" FROM "patient_encounters" WHERE "video_call_session_id" = ANY($1::uuid[])`,
    [calls],
  );
  const holder = new Map<string, string>(
    rows.map((r: { id: string; video_call_session_id: string }) => [r.video_call_session_id, r.id]),
  );
  const claimed = new Set<string>();
  for (const r of records) {
    const call = r.videoCallSessionId;
    if (typeof call !== "string") continue;
    const held = holder.get(call);
    if ((held && held !== r.id) || claimed.has(call)) r.videoCallSessionId = null;
    else claimed.add(call);
  }
}

/**
 * Columns an upsert writes for a new row but never changes on an existing one. A call's join link
 * (`invite_token`, a credential) is never in a backup: each restored call gets a fresh random one
 * nobody knows, so the old link stays dead, while a call already on this server keeps its own.
 * (Postgres checks NOT NULL on the proposed row before it sees the conflict, so the column has to
 * be in the insert either way.)
 */
const KEEP_ON_UPDATE: Record<string, string[]> = {
  video_call_sessions: ["inviteToken"],
};

/**
 * Video calls (Q83): a fresh join link for every record (kept out of updates, KEEP_ON_UPDATE),
 * and an expiry for phone backups, which have none: the call's end, else its creation (long past
 * either way). The users a clinical backup doesn't carry are dropped from the row, as for other
 * tables.
 */
async function prepareCallRecords(records: Record<string, any>[]): Promise<void> {
  await dropUnknownLinks(records, "startedById", "users");
  await dropUnknownLinks(records, "photoConsentById", "users");
  fillCallRecords(records);
}

/** The pure part of prepareCallRecords. */
function fillCallRecords(records: Record<string, any>[], now: Date = new Date()): void {
  for (const r of records) {
    r.inviteToken = randomBytes(24).toString("hex");
    if (r.expiresAt === null || r.expiresAt === undefined || r.expiresAt === "") {
      r.expiresAt = r.endedAt || r.createdAt || now.toISOString();
    }
    if (r.isRevoked === null || r.isRevoked === undefined) delete r.isRevoked;
  }
}

/** Links to visits, users, missions and calls checked before each table that carries them. */
async function dropUnavailableLinks(tableName: string, records: Record<string, any>[]): Promise<void> {
  switch (tableName) {
    case "video_call_sessions":
      await prepareCallRecords(records);
      break;
    case "patient_media":
      await dropUnknownLinks(records, "videoCallSessionId", "video_call_sessions");
      break;
    case "patient_list_items":
      await dropUnknownRecorders(records);
      break;
    case "patient_encounters":
      await dropUnknownRecorders(records);
      await dropUnknownLinks(records, "missionId", "missions");
      await dropUnavailableCalls(records);
      break;
    case "patient_observations":
      await dropUnknownRecorders(records);
      await dropUnknownLinks(records, "encounterId", "patient_encounters");
      break;
    case "notes":
    case "rx_orders":
      await dropUnknownLinks(records, "encounterId", "patient_encounters");
      break;
  }
}

/**
 * Upserts records in batches; a failed batch is retried row by row. Patients whose record
 * number is already taken by another patient are returned (without the number) for a second
 * pass, so they get a new number instead of failing.
 */
async function writeRecords(
  tableName: string,
  records: Record<string, any>[],
  conflictStrategy: ConflictStrategy,
  result: RestoreTableResult,
): Promise<Record<string, any>[]> {
  const deferred: Record<string, any>[] = [];

  for (const group of groupByColumns(records)) {
    for (let i = 0; i < group.length; i += BATCH_SIZE) {
      const batch = group.slice(i, i + BATCH_SIZE);

      try {
        const upsert = buildUpsertSQL(tableName, batch, conflictStrategy);
        if (!upsert) continue;

        // Parameterized: the query carries $1..$n placeholders, so it must go
        // through the pg driver directly — sql.raw() takes no bind values.
        const pgResult = await pg().query(upsert.query, upsert.values);

        // Approximate counts based on strategy
        // PostgreSQL doesn't easily distinguish inserts vs updates in ON CONFLICT
        const affected = pgResult.rowCount ?? 0;

        if (conflictStrategy === "skip") {
          result.inserted += affected;
          result.skipped += batch.length - affected;
        } else {
          // For overwrite/newer_wins, we count all affected as "updated" since we can't distinguish
          result.inserted += affected;
        }
      } catch {
        // Per-batch failure — try individual records
        for (const record of batch) {
          try {
            const singleUpsert = buildUpsertSQL(tableName, [record], conflictStrategy);
            if (!singleUpsert) continue;
            const single = await pg().query(singleUpsert.query, singleUpsert.values);
            if (conflictStrategy === "skip" && (single.rowCount ?? 0) === 0) result.skipped++;
            else result.inserted++;
          } catch (recordError: any) {
            if (tableName === "patients" && "mrn" in record && isMrnConflict(recordError)) {
              const { mrn: _taken, ...rest } = record;
              deferred.push(rest);
              continue;
            }
            result.failed++;
            result.errors!.push(
              `Record ${record.id}: ${recordError.message?.slice(0, 200)}`,
            );
          }
        }
      }
    }
  }

  return deferred;
}

/**
 * Restore a single table from backup data.
 */
async function restoreTable(
  tableName: string,
  tableData: { columns: string[]; records: Record<string, any>[] },
  conflictStrategy: ConflictStrategy,
): Promise<RestoreTableResult> {
  const result: RestoreTableResult = {
    tableName,
    inserted: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  };

  if (!tableData.records || tableData.records.length === 0) {
    return result;
  }

  // Map all records
  const mappedRecords: Record<string, any>[] = [];
  for (const record of tableData.records) {
    const mapped = mapRecord(record, tableName);
    if (mapped) {
      mappedRecords.push(mapped);
    } else {
      result.failed++;
      result.errors!.push(`Failed to map record (missing id or unknown table)`);
    }
  }

  await dropUnavailableLinks(tableName, mappedRecords);

  if (tableName === "patients") {
    // Patients with a record number go first, then the sequence moves past them, then patients
    // without one (or whose number another patient here already has) take new numbers, in
    // creation order like the migration that introduced the numbers.
    await keepCurrentMrns(mappedRecords);
    const withMrn = mappedRecords.filter((r) => "mrn" in r);
    const withoutMrn = sortByCreation(mappedRecords.filter((r) => !("mrn" in r)));
    const deferred = await writeRecords(tableName, withMrn, conflictStrategy, result);
    await bumpMrnSequence();
    await writeRecords(tableName, [...withoutMrn, ...sortByCreation(deferred)], conflictStrategy, result);
    await bumpMrnSequence();
    return result;
  }

  await writeRecords(tableName, mappedRecords, conflictStrategy, result);
  return result;
}

/**
 * The list rows belong with their patients (the old text columns are only summaries of them):
 * when patients are restored from a backup that has list rows, the rows come along, so the
 * conversion below never turns their summaries into duplicate, uncoded rows.
 */
function withCompanionTables(selectedTables: string[], backupData: BackupData): string[] {
  const out = [...selectedTables];
  if (
    out.includes("patients") &&
    !out.includes("patient_list_items") &&
    (backupData.tables.patient_list_items?.records?.length ?? 0) > 0
  ) {
    out.push("patient_list_items");
  }
  return out;
}

/** Patient ids a restore of these tables may have touched. */
function touchedPatientIds(backupData: BackupData, tables: string[]): string[] {
  const ids = new Set<string>();
  if (tables.includes("patients")) {
    for (const r of backupData.tables.patients?.records ?? []) {
      if (typeof r?.id === "string") ids.add(r.id);
    }
  }
  if (tables.includes("patient_list_items")) {
    for (const r of backupData.tables.patient_list_items?.records ?? []) {
      const id = r?.patient_id ?? r?.patientId;
      if (typeof id === "string") ids.add(id);
    }
  }
  return [...ids];
}

/** Prescription ids a restore of these tables may have touched. */
function touchedRxOrderIds(backupData: BackupData, tables: string[]): string[] {
  const ids = new Set<string>();
  if (tables.includes("rx_orders")) {
    for (const r of backupData.tables.rx_orders?.records ?? []) {
      if (typeof r?.id === "string") ids.add(r.id);
    }
  }
  if (tables.includes("rx_order_items")) {
    for (const r of backupData.tables.rx_order_items?.records ?? []) {
      const id = r?.rx_order_id ?? r?.rxOrderId;
      if (typeof id === "string") ids.add(id);
    }
  }
  return [...ids];
}

/**
 * After the tables are in: each touched prescription's item rows are rewritten from its JSON as
 * it now stands here. A backup from before Phase 4 has no item rows, so they are made here; a
 * newer backup's rows already match and keep their codes; an order the restore skipped keeps
 * rows that match its current JSON.
 */
async function rebuildRxItems(rxOrderIds: string[]): Promise<RestoreTableResult> {
  const result: RestoreTableResult = {
    tableName: RX_ITEMS_FROM_JSON,
    inserted: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  };
  if (rxOrderIds.length === 0) return result;
  const { rows: orders } = await pg().query(
    `SELECT "id", "patient_id", "prescriptions" FROM "rx_orders" WHERE "id" = ANY($1::uuid[])`,
    [rxOrderIds],
  );
  const ids: string[] = orders.map((o: { id: string }) => o.id);
  if (ids.length === 0) return result;
  const countRows = async () => {
    const { rows } = await pg().query(
      `SELECT count(*)::int AS n FROM "rx_order_items" WHERE "rx_order_id" = ANY($1::uuid[])`,
      [ids],
    );
    return Number(rows[0]?.n ?? 0);
  };
  const before = await countRows();
  for (const o of orders as Array<{ id: string; patient_id: string; prescriptions: unknown }>) {
    try {
      await db.transaction((tx) =>
        writeRxItems(tx, { id: o.id, patientId: o.patient_id, prescriptions: o.prescriptions }),
      );
    } catch (error: any) {
      result.failed++;
      result.errors!.push(`Prescription ${o.id}: ${error.message?.slice(0, 200)}`);
    }
  }
  result.inserted = Math.max(0, (await countRows()) - before);
  return result;
}

/**
 * After the tables are in: history text that no list row explains becomes rows (source
 * `legacy_text`, "No allergies" → the "no known allergies" row), then the six old columns are
 * rewritten from the rows. A backup from before list rows existed ends with the rows the
 * migration would have made; a newer backup's rows already explain its text, so nothing is
 * added twice (OpenEMR plan, F12 and D5).
 */
async function convertHistoryText(patientIds: string[]): Promise<RestoreTableResult> {
  const result: RestoreTableResult = {
    tableName: LIST_ITEMS_FROM_TEXT,
    inserted: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  };
  if (patientIds.length === 0) return result;

  const { rows: present } = await pg().query(
    `SELECT "id" FROM "patients" WHERE "id" = ANY($1::uuid[])`,
    [patientIds],
  );
  const ids: string[] = present.map((r: { id: string }) => r.id);
  if (ids.length === 0) return result;

  const countRows = async () => {
    const { rows } = await pg().query(
      `SELECT count(*)::int AS n FROM "patient_list_items" WHERE "patient_id" = ANY($1::uuid[])`,
      [ids],
    );
    return Number(rows[0]?.n ?? 0);
  };

  const before = await countRows();
  for (const id of ids) {
    try {
      await refreshSummaries(db, id);
    } catch (error: any) {
      result.failed++;
      result.errors!.push(`Patient ${id}: ${error.message?.slice(0, 200)}`);
    }
  }
  result.inserted = (await countRows()) - before;
  return result;
}

/**
 * Restore selected tables from a backup, respecting FK dependency order.
 */
export async function executeRestoreInMemory(
  options: RestoreOptions,
): Promise<RestoreTableResult[]> {
  const { backupData, conflictStrategy, destructive } = options;
  const selectedTables = withCompanionTables(options.selectedTables, backupData);

  // Q117: automatic sending to OpenEMR pauses before anything is written, until an admin resumes
  // it (restored rows keep their old times, so the change scan wouldn't see them; Phase 6).
  await pauseAfterRestore();
  // Phase 7 (RD10, RD14): FHIR API bulk exports running now are cancelled and their files deleted;
  // after the restore a `restore` log row makes a later `_since` before it export everything.
  const restoreStartedAt = new Date();
  const apiExportsCancelled = await beforeRestoreApiExports();

  // If destructive mode, TRUNCATE selected tables in reverse FK order first
  if (destructive) {
    const reversedTables = [...TABLE_RESTORE_ORDER]
      .reverse()
      .filter((t) => selectedTables.includes(t));
    // Add any selected tables not in the order list
    for (const t of selectedTables) {
      if (!reversedTables.includes(t)) {
        reversedTables.unshift(t); // Truncate unknown tables first
      }
    }

    for (const tableName of reversedTables) {
      try {
        // Visits and calls are deleted row by row, not truncated: TRUNCATE … CASCADE would also
        // empty every table pointing at them (notes and prescriptions point at a visit; visits
        // and photos at a call), where the link is only cleared instead.
        if (tableName === "patient_encounters") {
          await db.delete(patientEncounters);
          continue;
        }
        if (tableName === "video_call_sessions") {
          await db.delete(videoCallSessions);
          continue;
        }
        await db.execute(sql.raw(`TRUNCATE TABLE "${tableName}" CASCADE`));
      } catch (err: any) {
        console.warn(`Failed to truncate ${tableName}:`, err.message);
        // Continue — table might not exist or have other issues
      }
    }

    // No patient is left, so numbering starts over: an old backup's patients get 1, 2, 3… in
    // creation order, as the migration numbered them.
    if (reversedTables.includes("patients")) await resetMrnSequenceIfEmpty();
  }

  // Sort selected tables by dependency order
  const orderedTables = TABLE_RESTORE_ORDER.filter((t) =>
    selectedTables.includes(t),
  );
  // Add any selected tables not in the order list (shouldn't happen, but safety)
  for (const t of selectedTables) {
    if (!orderedTables.includes(t)) {
      orderedTables.push(t);
    }
  }

  const results: RestoreTableResult[] = [];
  const restored: string[] = [];

  for (const tableName of orderedTables) {
    const tableData = backupData.tables[tableName];
    if (!tableData) {
      results.push({
        tableName,
        inserted: 0,
        updated: 0,
        skipped: 0,
        failed: 0,
        errors: ["Table not found in backup data"],
      });
      continue;
    }

    try {
      const tableResult = await restoreTable(
        tableName,
        tableData,
        conflictStrategy,
      );
      results.push(tableResult);
      restored.push(tableName);
    } catch (error: any) {
      results.push({
        tableName,
        inserted: 0,
        updated: 0,
        skipped: 0,
        failed: tableData.records?.length || 0,
        errors: [`Table restore failed: ${error.message?.slice(0, 500)}`],
      });
    }
  }

  // Only after every table is in: list rows restored after their patients must be present
  // before the old text is compared with them.
  const patientIds = touchedPatientIds(backupData, restored);
  if (patientIds.length > 0) {
    const converted = await convertHistoryText(patientIds);
    if (converted.inserted > 0 || converted.failed > 0) results.push(converted);
  }

  const rxOrderIds = touchedRxOrderIds(backupData, restored);
  if (rxOrderIds.length > 0) {
    const rebuilt = await rebuildRxItems(rxOrderIds);
    if (rebuilt.inserted > 0 || rebuilt.failed > 0) results.push(rebuilt);
  }

  await afterRestoreApiExports(restoreStartedAt, apiExportsCancelled);

  return results;
}
