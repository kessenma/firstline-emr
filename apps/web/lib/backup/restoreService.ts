// apps/web/lib/backup/restoreService.ts
// Core logic for restoring backup data into PostgreSQL.

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getPool } from "@/db/connection";
import { TABLE_COLUMN_MAPS, TABLE_RESTORE_ORDER } from "./columnMaps";
import type { ConflictStrategy, RestoreTableResult } from "@firstline/shared/admin";
import {
  checkBackupFile,
  readTableRecords,
  type BackupSource,
  type CheckedBackup,
} from "./stream/backupFile";

const BATCH_SIZE = 100;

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

  return mapped;
}

/**
 * Build the raw SQL for a batch upsert with the given conflict strategy.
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

  let onConflict: string;
  switch (conflictStrategy) {
    case "skip":
      onConflict = "ON CONFLICT (id) DO NOTHING";
      break;
    case "overwrite": {
      const updateCols = columns
        .filter((c) => c !== "id")
        .map((c) => `"${camelToSnake(c)}" = EXCLUDED."${camelToSnake(c)}"`)
        .join(", ");
      onConflict = updateCols
        ? `ON CONFLICT (id) DO UPDATE SET ${updateCols}`
        : "ON CONFLICT (id) DO NOTHING";
      break;
    }
    case "newer_wins": {
      const updateCols = columns
        .filter((c) => c !== "id")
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
 * Restore a single table from backup data. Records are mapped and written as
 * they are read, in batches of BATCH_SIZE mapped records.
 */
async function restoreTable(
  tableName: string,
  tableData: RestoreTableInput,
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

  if (tableData.empty) {
    return result;
  }

  // A null record can't be mapped: the table fails before anything is written.
  if (tableData.nullRecord) mapRecord(null as any, tableName);

  // Mapping errors are listed before write errors.
  const mapErrors: string[] = [];
  const writeErrors: string[] = [];
  let pending: Record<string, any>[] = [];

  for await (const records of tableData.records()) {
    for (const record of records) {
      const mapped = mapRecord(record as Record<string, any>, tableName);
      if (mapped) {
        pending.push(mapped);
        if (pending.length === BATCH_SIZE) {
          await writeBatch(tableName, pending, conflictStrategy, result, writeErrors);
          pending = [];
        }
      } else {
        result.failed++;
        mapErrors.push(`Failed to map record (missing id or unknown table)`);
      }
    }
  }
  if (pending.length > 0) {
    await writeBatch(tableName, pending, conflictStrategy, result, writeErrors);
  }

  result.errors = [...mapErrors, ...writeErrors];
  return result;
}

/** Upserts one batch; a failed batch is retried row by row. */
async function writeBatch(
  tableName: string,
  batch: Record<string, any>[],
  conflictStrategy: ConflictStrategy,
  result: RestoreTableResult,
  errors: string[],
): Promise<void> {
  try {
    const upsert = buildUpsertSQL(tableName, batch, conflictStrategy);
    if (!upsert) return;

    // Parameterized: the query carries $1..$n placeholders, so it must go
    // through the pg driver directly — sql.raw() takes no bind values.
    // getPool(): pg-pool's bookkeeping needs the pool itself as `this`.
    const pgResult = await getPool().query(upsert.query, upsert.values);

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
  } catch (error: any) {
    // Per-batch failure — try individual records
    for (const record of batch) {
      try {
        const singleUpsert = buildUpsertSQL(
          tableName,
          [record],
          conflictStrategy,
        );
        if (singleUpsert) {
          await getPool().query(singleUpsert.query, singleUpsert.values);
          result.inserted++;
        }
      } catch (recordError: any) {
        result.failed++;
        errors.push(
          `Record ${record.id}: ${recordError.message?.slice(0, 200)}`,
        );
      }
    }
  }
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
  const { selectedTables, conflictStrategy, destructive } = options;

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
        await db.execute(sql.raw(`TRUNCATE TABLE "${tableName}" CASCADE`));
      } catch (err: any) {
        console.warn(`Failed to truncate ${tableName}:`, err.message);
        // Continue — table might not exist or have other issues
      }
    }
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

  return results;
}
