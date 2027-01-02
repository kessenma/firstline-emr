// Docs: https://docs.firstline.care/self-hosting/backups/
// apps/web/lib/backup/restoreService.ts
// Core logic for restoring backup data into PostgreSQL. A backup file is read as a stream
// (checked whole first, then table by table), so memory grows with the ids a restore has to
// remember (touched patients and prescriptions, patients waiting for a record number), never
// with the records themselves.

import { randomHex } from "@/lib/randomCodes";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getPool } from "@/db/connection";
import { patientEncounters, surgicalCases, videoCallSessions } from "@/db/schema";
import { refreshSummaries } from "@/lib/clinical/listItems";
import { pauseAfterRestore } from "@/lib/fhir/autosend/pauses";
import { afterRestoreApiExports, beforeRestoreApiExports } from "@/lib/fhir/api/bulk/restore";
import { writeRxItems } from "@/lib/rx/items";
import {
  COLUMN_NAMES_BEFORE_THE_CUTOVER,
  TABLE_COLUMN_MAPS,
  TABLE_RESTORE_ORDER,
  getReversedColumnMap,
} from "./columnMaps";
import { putBackPatientSpecialties, putBackPersonSpecialties } from "@/lib/specialties/copy";
import type { ConflictStrategy, RestoreTableResult } from "@firstline/shared/admin";
import { CLINICIAN, isClinician } from "@firstline/shared/user";
import {
  checkBackupFile,
  MissingBackupTablesError,
  readTableRecords,
  type BackupSource,
  type CheckedBackup,
} from "./stream/backupFile";

const BATCH_SIZE = 100;

/** Result row for list items made from old history text after the restore (OpenEMR plan, F12). */
export const LIST_ITEMS_FROM_TEXT = "patient_list_items (from old history text)";

/** Result row for prescription lines rebuilt from `rx_orders.prescriptions` after the restore. */
export const RX_ITEMS_FROM_JSON = "rx_order_items (from prescriptions)";
/** Result name used only when making again what people and patients hold fails. */
export const SPECIALTY_HOLDINGS = "specialties (from people and patients)";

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

/** One table of a backup as restore reads it: its records come in batches. */
export interface RestoreTableInput {
  /** Number of records (what a table that fails as a whole reports as failed). */
  recordCount: number;
  /** No records to restore. */
  empty: boolean;
  /** A record is null: such a table fails before anything is written. */
  nullRecord: boolean;
  records(): AsyncIterable<unknown[]>;
}

/** A backup's tables by name; null when the backup doesn't have the table. */
export type RestoreTables = (tableName: string) => RestoreTableInput | null;

/** The tables of a backup already parsed into memory. */
export function tablesFromBackupData(backupData: BackupData): RestoreTables {
  return (tableName) => {
    const tableData = backupData.tables[tableName];
    if (!tableData) return null;
    const records = tableData.records;
    return {
      recordCount: records?.length || 0,
      empty: !records || records.length === 0,
      nullRecord: Array.isArray(records) && records.some((r) => r === null || r === undefined),
      async *records() {
        yield [...records];
      },
    };
  };
}

/** The tables of a backup file checked by checkBackupFile, read one at a time. */
export function tablesFromBackupFile(source: BackupSource, checked: CheckedBackup): RestoreTables {
  return (tableName) => {
    const table = checked.table(tableName);
    if (!table || table.layout.missing) return null;
    const { layout } = table;
    if (layout.recordsNotList) {
      return {
        recordCount: 0,
        empty: false,
        nullRecord: false,
        // eslint-disable-next-line require-yield
        async *records() {
          throw new TypeError("records is not a list");
        },
      };
    }
    return {
      recordCount: table.recordCount,
      empty: !layout.records || table.recordCount === 0,
      nullRecord: layout.nullRecord,
      records: () => readTableRecords(source, table),
    };
  };
}

/**
 * A record number from a backup: a positive whole number, or undefined (none, so the patient gets
 * the next number from the sequence).
 */
export function normalizeMrn(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(String(value).trim());
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/**
 * Map a single record from PowerSync snake_case → Drizzle camelCase,
 * parsing JSON columns as needed.
 */
export function mapRecord(
  record: Record<string, any>,
  tableName: string,
): Record<string, any> | null {
  const tableMap = TABLE_COLUMN_MAPS[tableName];
  if (!tableMap) return null;

  const mapped: Record<string, any> = {};

  // A backup made before the cutover names five columns as they were named then.
  const before = COLUMN_NAMES_BEFORE_THE_CUTOVER[tableName];

  for (const [recordCol, value] of Object.entries(record)) {
    const renamed = before?.[recordCol];
    // The name of today wins when a record carries both.
    const psCol = renamed && !(renamed in record) ? renamed : recordCol;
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

  // A backup made before the cutover holds the word a clinician was stored under then, which
  // the database's list of account types no longer has. The account comes back under the
  // word stored today. One word is stored, never two; a word that is neither is left as it
  // is, and the database refuses that row as it always did.
  if (tableName === "users" && isClinician(mapped.accountType)) mapped.accountType = CLINICIAN;

  return mapped;
}

/** The field of a mapped record that holds a list of specialty names, per table. */
const SPECIALTY_LIST_FIELD: Readonly<Record<string, string>> = {
  users: "doctorSpecialty",
  patients: "specialties",
};

/**
 * A backup says a person's and a patient's specialties as a list of names on their record
 * (one made before the cutover because the list was a column; one made after it because
 * backupGenerator.ts keeps writing it there). The database has no such column: the names are
 * taken off the mapped records here, before they are written, and given as rows once the
 * records are in (giveSpecialtyLists). A record without the field is not listed, so a
 * person or patient it brings back keeps the rows they have.
 */
export function takeSpecialtyLists(
  tableName: string,
  records: Record<string, any>[],
): Array<{ id: string; names: string[]; updatedAt: unknown }> {
  const field = SPECIALTY_LIST_FIELD[tableName];
  if (!field) return [];
  const out: Array<{ id: string; names: string[]; updatedAt: unknown }> = [];
  for (const record of records) {
    if (!(field in record)) continue;
    let value = record[field];
    delete record[field];
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        // Text that is not a list: one name, as the old column's text was read.
        value = value.trim() === "" ? [] : [value];
      }
    }
    const names = Array.isArray(value) ? value.filter((name): name is string => typeof name === "string") : [];
    out.push({ id: String(record.id), names, updatedAt: record.updatedAt });
  }
  return out;
}

/**
 * Give the lists taken off a batch, after the batch is written, by the rule the column
 * followed when it was one: a person or patient this restore made gets the list; one that
 * was already here gets it when the strategy overwrites, or when it takes the newer of the
 * two and the backup's record is the newer; with "skip" one already here keeps their own.
 * A name that matches no specialty is kept as a retired one (plan D32): a restore puts back
 * what a backup held.
 */
async function giveSpecialtyLists(
  tableName: string,
  lists: Array<{ id: string; names: string[]; updatedAt: unknown }>,
  hereBefore: Map<string, number>,
  conflictStrategy: ConflictStrategy,
  onError: (id: string, message: string) => void,
): Promise<void> {
  for (const { id, names, updatedAt } of lists) {
    const was = hereBefore.get(id);
    const give =
      was === undefined ||
      conflictStrategy === "overwrite" ||
      (conflictStrategy === "newer_wins" && timestampMs(updatedAt) > was);
    if (!give) continue;
    try {
      if (tableName === "users") await putBackPersonSpecialties(db, id, names);
      else await putBackPatientSpecialties(db, id, names);
    } catch (error: any) {
      onError(id, `specialties: ${String(error?.message ?? error).slice(0, 300)}`);
    }
  }
}

/** The rows of a batch that are already here, with when each last changed. */
async function rowsHereBefore(tableName: string, ids: string[]): Promise<Map<string, number>> {
  const here = new Map<string, number>();
  if (ids.length === 0) return here;
  const result = await db.execute(
    sql`SELECT id::text AS id, updated_at FROM ${sql.identifier(tableName)} WHERE id::text IN (${sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )})`,
  );
  const rows = ((result as any).rows ?? result) as Array<{ id: string; updated_at: unknown }>;
  for (const row of rows) here.set(row.id, timestampMs(row.updated_at));
  return here;
}

/**
 * Build the raw SQL for a batch upsert with the given conflict strategy. Every record must have
 * the same keys (see `groupByColumns`): a column missing from the records is left out, so it
 * gets its default on insert and keeps its current value on update.
 */
export function buildUpsertSQL(
  tableName: string,
  records: Record<string, any>[],
  conflictStrategy: ConflictStrategy,
  keepColumns: string[] = [],
): { query: string; values: any[] } | null {
  if (records.length === 0) return null;

  // The database's own column names: the table's map says them (a column's stored name is
  // not always its field's name in snake_case: prescribingDr is stored as prescriber_name).
  const stored = getReversedColumnMap(tableName)?.columns ?? {};
  const camelToSnake = (field: string) => stored[field] ?? fieldToSnake(field);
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

  const keep = new Set([...(KEEP_ON_UPDATE[tableName] ?? []), ...keepColumns]);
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
function fieldToSnake(str: string): string {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

/**
 * Splits records into groups with the same set of keys, in order of first appearance, so each
 * upsert names exactly the columns its records carry.
 */
export function groupByColumns(records: Record<string, any>[]): Record<string, any>[][] {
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
export function timestampMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value !== "string" || value === "") return Number.POSITIVE_INFINITY;
  let ms = Date.parse(value);
  if (Number.isNaN(ms)) ms = Date.parse(value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
}

/** Records by `createdAt`, then id (records without a time last). */
export function sortByCreation(records: Record<string, any>[]): Record<string, any>[] {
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
export async function bumpMrnSequence(): Promise<void> {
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
export const KEEP_ON_UPDATE: Record<string, string[]> = {
  video_call_sessions: ["inviteToken"],
};

/**
 * Video calls (Q83): a fresh join link for every record (kept out of updates, KEEP_ON_UPDATE),
 * and an expiry for phone backups, which have none: the call's end, else its creation (long past
 * either way). The users a clinical backup doesn't carry are dropped from the row, as for other
 * tables.
 */
export async function prepareCallRecords(records: Record<string, any>[]): Promise<void> {
  await dropUnknownLinks(records, "startedById", "users");
  await dropUnknownLinks(records, "photoConsentById", "users");
  fillCallRecords(records);
}

/** The pure part of prepareCallRecords. */
export function fillCallRecords(records: Record<string, any>[], now: Date = new Date()): void {
  for (const r of records) {
    r.inviteToken = randomHex(24);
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
      // A paper page of the anesthesia record: kept without its case when the case is not here.
      await dropUnknownLinks(records, "caseId", "surgical_cases");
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
    default:
      await dropUnavailableAnesthesiaLinks(tableName, records);
  }
}

/**
 * The anesthesia record's links to accounts, visits, missions and cases. Every one of them has a
 * name snapshot beside it or is optional, so a row whose account (or visit, mission, case) is
 * not on this server is kept without the link instead of failing on the foreign key.
 */
const ANESTHESIA_LINKS: Record<string, Array<[field: string, table: string]>> = {
  surgical_cases: [
    ["encounterId", "patient_encounters"],
    ["missionId", "missions"],
    ["chartingUserId", "users"],
    ["createdById", "users"],
    ["signedById", "users"],
    ["confirmedById", "users"],
    ["cancelledById", "users"],
  ],
  case_staff: [
    ["userId", "users"],
    ["authorId", "users"],
    ["uploadedById", "users"],
    ["struckById", "users"],
  ],
  anesthesia_assessments: [
    ["caseId", "surgical_cases"],
    ["authorId", "users"],
    ["uploadedById", "users"],
    ["struckById", "users"],
  ],
  case_controlled_drugs: [["witnessUserId", "users"]],
  case_templates: [["updatedById", "users"]],
  drug_list: [["updatedById", "users"]],
  la_limit_tables: [["pickedById", "users"]],
  patient_clearances: [["markedById", "users"]],
  // Organization modules: who switched a module (the name stays beside it).
  org_modules: [["changedById", "users"]],
  // My cases: names sit beside the account links; a mission not on this server leaves the row
  // under its scope key. mission_roles.user_id is the row itself and is never dropped.
  case_assignments: [
    ["missionId", "missions"],
    ["userId", "users"],
    ["localStaffId", "mission_local_staff"],
    ["addedById", "users"],
    ["removedById", "users"],
  ],
  case_calls: [
    ["missionId", "missions"],
    ["sentById", "users"],
    ["closedById", "users"],
  ],
  case_list_drafts: [
    ["missionId", "missions"],
    ["editedById", "users"],
  ],
  case_list_publications: [
    ["missionId", "missions"],
    ["publishedById", "users"],
  ],
  mission_case_settings: [
    ["missionId", "missions"],
    ["updatedById", "users"],
  ],
  mission_roles: [
    ["missionId", "missions"],
    ["addedById", "users"],
  ],
  mission_local_staff: [
    ["missionId", "missions"],
    ["createdById", "users"],
  ],
  case_room_teams: [
    ["missionId", "missions"],
    ["userId", "users"],
    ["localStaffId", "mission_local_staff"],
    ["publishedById", "users"],
  ],
  team_members: [
    ["missionId", "missions"],
    ["addedById", "users"],
    ["leftById", "users"],
  ],
  // Anesthesia round 2: a name sits beside every account link; a mission not on this server
  // leaves the row under its scope key; a request keeps its row without the case that closed
  // it. request_id and row_id are the rows' own parents and are never cleared.
  case_handoffs: [["receiverUserId", "users"]],
  mission_anesthesia_settings: [
    ["missionId", "missions"],
    ["updatedById", "users"],
  ],
  anesthesia_requests: [
    ["missionId", "missions"],
    ["askedById", "users"],
    ["heldById", "users"],
    ["closedById", "users"],
    ["caseId", "surgical_cases"],
  ],
  anesthesia_request_events: [
    ["byId", "users"],
    ["toId", "users"],
  ],
  anesthesia_list_changes: [
    ["byId", "users"],
    ["missionId", "missions"],
  ],
  mission_drug_sheet_rows: [
    ["missionId", "missions"],
    ["updatedById", "users"],
  ],
  mission_drug_sheet_changes: [
    ["missionId", "missions"],
    ["byId", "users"],
  ],
};
const ANESTHESIA_ENTRY_TABLES = [
  "case_events",
  "case_doses",
  "case_fluids",
  "case_readings",
  "case_checklist",
  "case_controlled_drugs",
  "case_infusion_steps",
  "case_handoffs",
];

async function dropUnavailableAnesthesiaLinks(
  tableName: string,
  records: Record<string, any>[],
): Promise<void> {
  const links = [...(ANESTHESIA_LINKS[tableName] ?? [])];
  if (ANESTHESIA_ENTRY_TABLES.includes(tableName)) {
    links.push(["authorId", "users"], ["uploadedById", "users"], ["struckById", "users"]);
  }
  for (const [field, table] of links) await dropUnknownLinks(records, field, table);
}
/** How writeRecords reports. */
interface WriteOptions {
  /** Columns written on insert but never changed on an existing row (besides KEEP_ON_UPDATE). */
  keep?: string[];
  /** Where a record's write error goes (default: the result's errors). */
  onError?: (record: Record<string, any>, message: string) => void;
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
  options: WriteOptions = {},
): Promise<Record<string, any>[]> {
  const deferred: Record<string, any>[] = [];
  const onError =
    options.onError ?? ((record: Record<string, any>, message: string) => result.errors!.push(`Record ${record.id}: ${message}`));

  for (const group of groupByColumns(records)) {
    for (let i = 0; i < group.length; i += BATCH_SIZE) {
      const batch = group.slice(i, i + BATCH_SIZE);

      try {
        const upsert = buildUpsertSQL(tableName, batch, conflictStrategy, options.keep);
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
            const singleUpsert = buildUpsertSQL(tableName, [record], conflictStrategy, options.keep);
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
            onError(record, String(recordError.message ?? "").slice(0, 200));
          }
        }
      }
    }
  }

  return deferred;
}

/** Where a patient waiting for a record number sorts (sortByCreation's order), kept without the record. */
interface PendingPatient {
  ms: number;
  id: string;
}

function comparePending(a: PendingPatient, b: PendingPatient): number {
  return a.ms - b.ms || a.id.localeCompare(b.id);
}

/**
 * Patients of the batch that already exist here without a record number. A restore leaves them
 * as they are (an update never sets the number), so they don't wait for one.
 */
async function existingWithoutMrn(records: Record<string, any>[]): Promise<Set<string>> {
  const ids = records.map((r) => r.id);
  if (ids.length === 0) return new Set();
  const { rows } = await pg().query(
    `SELECT "id" FROM "patients" WHERE "id" = ANY($1::uuid[]) AND "mrn" IS NULL`,
    [ids],
  );
  return new Set(rows.map((r: { id: string }) => r.id));
}

/**
 * Gives record numbers to patients this restore wrote without one, in the given order, from the
 * sequence's next value on (what the database default would have handed out had they been
 * inserted in that order). Patients that aren't here or already have a number are passed over.
 */
async function numberPendingPatients(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { rows } = await pg().query(
    `SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END AS next FROM patients_mrn_seq`,
  );
  let next = Number(rows[0].next);
  const CHUNK = 10_000;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const updated = await pg().query(
      `UPDATE "patients" p SET "mrn" = s.n
         FROM (
           SELECT q."id", $2::bigint + row_number() OVER (ORDER BY u.ord) - 1 AS n
             FROM unnest($1::uuid[]) WITH ORDINALITY AS u(id, ord)
             JOIN "patients" q ON q."id" = u.id AND q."mrn" IS NULL
         ) s
        WHERE p."id" = s."id"`,
      [chunk, next],
    );
    next += updated.rowCount ?? 0;
  }
}

/** Ids a restored record touches, for the steps that run after every table is in. */
export class TouchedIds {
  readonly patients = new Set<string>();
  readonly rxOrders = new Set<string>();

  /** Notes the ids one raw backup record of `tableName` touches. */
  note(tableName: string, record: any): void {
    switch (tableName) {
      case "patients":
        if (typeof record?.id === "string") this.patients.add(record.id);
        break;
      case "patient_list_items": {
        const id = record?.patient_id ?? record?.patientId;
        if (typeof id === "string") this.patients.add(id);
        break;
      }
      case "rx_orders":
        if (typeof record?.id === "string") this.rxOrders.add(record.id);
        break;
      case "rx_order_items": {
        const id = record?.rx_order_id ?? record?.rxOrderId;
        if (typeof id === "string") this.rxOrders.add(id);
        break;
      }
    }
  }

  /** Whether records of this table touch anything here. */
  static tracks(tableName: string): boolean {
    return ["patients", "patient_list_items", "rx_orders", "rx_order_items"].includes(tableName);
  }

  addAll(other: TouchedIds): void {
    for (const id of other.patients) this.patients.add(id);
    for (const id of other.rxOrders) this.rxOrders.add(id);
  }
}

/**
 * Restore a single table. Records are mapped and written as they are read, in batches of
 * BATCH_SIZE mapped records; the ids later steps need are noted in `touched` (only when the
 * table didn't fail as a whole).
 *
 * Patients: those with a record number are written as they come. Those without one (or whose
 * number another patient here already has) are written with no number and remembered by id
 * and creation time only; once the table is in, the sequence moves past every number in use
 * and they get the next numbers in creation order, as the migration that introduced the
 * numbers did (first those without a number, then those whose number was taken).
 */
async function restoreTable(
  tableName: string,
  tableData: RestoreTableInput,
  conflictStrategy: ConflictStrategy,
  touched: TouchedIds,
): Promise<RestoreTableResult> {
  const result: RestoreTableResult = {
    tableName,
    inserted: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  };

  if (tableData.empty) {
    return result;
  }

  // A null record can't be mapped: the table fails before anything is written.
  if (tableData.nullRecord) mapRecord(null as any, tableName);

  const isPatients = tableName === "patients";
  const tracks = TouchedIds.tracks(tableName);
  const seen = new TouchedIds();

  // Mapping errors are listed before write errors; for patients, the errors of those written
  // with a number before those that waited for one (sorted like them).
  const mapErrors: string[] = [];
  const writeErrors: string[] = [];
  const pendingErrors: Array<{ key: PendingPatient; deferred: boolean; message: string }> = [];
  const withoutMrn: PendingPatient[] = [];
  const deferredMrn: PendingPatient[] = [];
  const keyOf = (r: Record<string, any>): PendingPatient => ({ ms: timestampMs(r.createdAt), id: String(r.id) });

  const flush = async (batch: Record<string, any>[]) => {
    // A person's or a patient's specialties: taken off the records, given as rows below.
    const lists = takeSpecialtyLists(tableName, batch);
    const hereBefore = lists.length > 0 ? await rowsHereBefore(tableName, lists.map((l) => l.id)) : new Map<string, number>();
    await writeBatch(batch);
    await giveSpecialtyLists(tableName, lists, hereBefore, conflictStrategy, (id, m) => writeErrors.push(`Record ${id}: ${m}`));
  };

  const writeBatch = async (batch: Record<string, any>[]) => {
    await dropUnavailableLinks(tableName, batch);
    if (!isPatients) {
      await writeRecords(tableName, batch, conflictStrategy, result, { onError: (r, m) => writeErrors.push(`Record ${r.id}: ${m}`) });
      return;
    }
    await keepCurrentMrns(batch);
    const withMrn = batch.filter((r) => "mrn" in r);
    const without = batch.filter((r) => !("mrn" in r));
    const deferred = await writeRecords(tableName, withMrn, conflictStrategy, result, {
      onError: (r, m) => writeErrors.push(`Record ${r.id}: ${m}`),
    });
    // Written with no number now (an existing row keeps its own), numbered after the table.
    const waiting = async (records: Record<string, any>[], list: PendingPatient[], isDeferred: boolean) => {
      if (records.length === 0) return;
      const alreadyHere = await existingWithoutMrn(records);
      for (const r of records) if (!alreadyHere.has(r.id)) list.push(keyOf(r));
      const rows = records.map((r) => ({ ...r, mrn: null }));
      await writeRecords(tableName, rows, conflictStrategy, result, {
        keep: ["mrn"],
        onError: (r, m) => pendingErrors.push({ key: keyOf(r), deferred: isDeferred, message: `Record ${r.id}: ${m}` }),
      });
    };
    await waiting(without, withoutMrn, false);
    await waiting(deferred, deferredMrn, true);
  };

  let pending: Record<string, any>[] = [];
  for await (const records of tableData.records()) {
    for (const record of records) {
      if (tracks) seen.note(tableName, record);
      const mapped = mapRecord(record as Record<string, any>, tableName);
      if (mapped) {
        pending.push(mapped);
        if (pending.length === BATCH_SIZE) {
          await flush(pending);
          pending = [];
        }
      } else {
        result.failed++;
        mapErrors.push(`Failed to map record (missing id or unknown table)`);
      }
    }
  }
  if (pending.length > 0) await flush(pending);

  if (isPatients) {
    await bumpMrnSequence();
    const order = [...withoutMrn.sort(comparePending), ...deferredMrn.sort(comparePending)];
    const seenIds = new Set<string>();
    const ids: string[] = [];
    for (const p of order) {
      if (!seenIds.has(p.id)) {
        seenIds.add(p.id);
        ids.push(p.id);
      }
    }
    await numberPendingPatients(ids);
    await bumpMrnSequence();
    pendingErrors.sort((a, b) => Number(a.deferred) - Number(b.deferred) || comparePending(a.key, b.key));
  }

  result.errors = [...mapErrors, ...writeErrors, ...pendingErrors.map((e) => e.message)];
  touched.addAll(seen);
  return result;
}

/**
 * The list rows belong with their patients (the old text columns are only summaries of them):
 * when patients are restored from a backup that has list rows, the rows come along, so the
 * conversion below never turns their summaries into duplicate, uncoded rows.
 */
export function withCompanionTables(selectedTables: string[], tables: RestoreTables): string[] {
  const out = [...selectedTables];
  if (
    out.includes("patients") &&
    !out.includes("patient_list_items") &&
    (tables("patient_list_items")?.recordCount ?? 0) > 0
  ) {
    out.push("patient_list_items");
  }
  // The specialty catalogue is two tables that only make sense together: emptying the fields
  // empties the specialties under them too, so a restore of one brings the other.
  for (const [one, other] of [
    ["specialty_fields", "specialties"],
    ["specialties", "specialty_fields"],
  ] as const) {
    if (out.includes(one) && !out.includes(other) && tables(other) !== null) out.push(other);
  }
  // A person's kind of care provider points at its row: the kinds come with the people, so a
  // backup from a release with more kinds lands on one with fewer.
  if (out.includes("users") && !out.includes("provider_kinds") && tables("provider_kinds") !== null) {
    out.push("provider_kinds");
  }
  return out;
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
 * Restore selected tables from a backup parsed into memory, respecting FK
 * dependency order.
 */
export async function executeRestore(
  options: RestoreOptions,
): Promise<RestoreTableResult[]> {
  const { backupData, ...rest } = options;
  return restoreTables(tablesFromBackupData(backupData), rest);
}

/**
 * Restore selected tables from a backup file read as a stream. The whole file
 * is read and checked first (complete, valid JSON, supported version, right
 * passphrase): a bad file throws BackupFileError before anything is written.
 * Then each table's records are read again, table by table in FK order.
 */
export async function restoreBackupFile(
  options: Omit<RestoreOptions, "backupData"> & { source: BackupSource },
): Promise<RestoreTableResult[]> {
  const { source, ...rest } = options;
  const checked = await checkBackupFile(source);
  return restoreTables(tablesFromBackupFile(source, checked), rest);
}

/**
 * Restore selected tables, respecting FK dependency order.
 */
export async function restoreTables(
  tables: RestoreTables,
  options: Omit<RestoreOptions, "backupData">,
): Promise<RestoreTableResult[]> {
  const { conflictStrategy, destructive } = options;

  // A destructive restore empties every selected table before reading the file's rows: a table
  // the file has no data for would be emptied and nothing put back. Refuse before anything is
  // touched. (Without emptying, such a table is only reported as "not found" below.)
  if (destructive) {
    const missing = options.selectedTables.filter((t) => tables(t) === null);
    if (missing.length > 0) throw new MissingBackupTablesError(missing);
  }

  const selectedTables = withCompanionTables(options.selectedTables, tables);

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
        // The kinds of care provider are never emptied: `users` points at them, so TRUNCATE …
        // CASCADE here would empty the accounts and everything under them. They are built-in
        // rows, the same on every server; the backup's rows are written over them below.
        if (tableName === "provider_kinds") continue;
        // Cases too: an assessment points at its case, and only that link is cleared.
        if (tableName === "surgical_cases") {
          await db.delete(surgicalCases);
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
  const touched = new TouchedIds();

  for (const tableName of orderedTables) {
    const tableData = tables(tableName);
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
        touched,
      );
      results.push(tableResult);
    } catch (error: any) {
      results.push({
        tableName,
        inserted: 0,
        updated: 0,
        skipped: 0,
        failed: tableData.recordCount,
        errors: [`Table restore failed: ${error.message?.slice(0, 500)}`],
      });
    }
  }

  // Only after every table is in: list rows restored after their patients must be present
  // before the old text is compared with them.
  if (touched.patients.size > 0) {
    const converted = await convertHistoryText([...touched.patients]);
    if (converted.inserted > 0 || converted.failed > 0) results.push(converted);
  }

  if (touched.rxOrders.size > 0) {
    const rebuilt = await rebuildRxItems([...touched.rxOrders]);
    if (rebuilt.inserted > 0 || rebuilt.failed > 0) results.push(rebuilt);
  }

  // What people and patients hold travels in a backup as a list of names on their record;
  // restoreTable gave the lists as rows while the people and patients came back
  // (takeSpecialtyLists, giveSpecialtyLists). A name the catalogue does not have is kept as
  // a retired specialty; when the catalogue's own row of that name comes back later, the
  // database moves its holders onto it (rule 3 in db/migrations/specialties.sql), so the
  // end state is the same whichever tables were chosen and in whatever order.

  // A backup made before My cases round 2 holds users.missions but no team_members: make the
  // membership rows from the array for every account that has none (accounts with rows are
  // left alone; the function keeps users.missions as it is). db/migrations/my_cases_round2.sql.
  if (selectedTables.includes("users")) {
    try {
      await db.execute(sql`select team_members_backfill()`);
    } catch (error: any) {
      results.push({
        tableName: "team_members",
        inserted: 0,
        updated: 0,
        skipped: 0,
        failed: 1,
        errors: [`Making mission membership rows failed: ${error.message?.slice(0, 500)}`],
      });
    }
  }

  await afterRestoreApiExports(restoreStartedAt, apiExportsCancelled);

  return results;
}
