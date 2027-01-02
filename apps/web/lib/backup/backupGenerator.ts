// Docs: https://docs.firstline.care/self-hosting/backups/
// apps/web/lib/backup/backupGenerator.ts
// Server-side backup generator: queries PostgreSQL tables and packages as backup JSON.

import { patientSpecialtyNamesSql, personSpecialtyNamesSql } from "@/lib/specialties/read";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getReversedColumnMap, TABLE_COLUMN_MAPS } from "./columnMaps";
import type { BackupTableManifest, BackupMode } from "@firstline/shared/admin";

interface GenerateBackupResult {
  buffer: Buffer;
  manifest: BackupTableManifest[];
  totalRecords: number;
}

/**
 * Tables whose backup records carry more than their own columns. A person's and a patient's
 * specialties are rows of their own since the cutover, but a backup keeps saying them where
 * it always did: as a list of names on the person's and the patient's record
 * (`doctor_specialty`, `specialties`). So the file's shape did not change, and a restore
 * reads a backup made before the cutover and one made after it the same way
 * (restoreService.ts, takeSpecialtyLists).
 */
export const BACKUP_SELECTS: Readonly<Record<string, string>> = {
  users: `SELECT t.*, ${personSpecialtyNamesSql("t")} AS doctor_specialty FROM "users" t`,
  patients: `SELECT t.*, ${patientSpecialtyNamesSql("t")} AS specialties FROM "patients" t`,
};

/**
 * Convert a row to the snake_case format of mobile backups. Rows from a raw `SELECT *` carry the
 * database's snake_case names; rows from a Drizzle select carry camelCase. Both are accepted.
 * JSON columns are stringified so the format matches PowerSync text storage.
 */
export function convertRowToSnakeCase(
  row: Record<string, any>,
  tableName: string,
): Record<string, any> | null {
  const reverseMap = getReversedColumnMap(tableName);
  if (!reverseMap) return null;

  const snakeToCamel = TABLE_COLUMN_MAPS[tableName]!.columns;

  const converted: Record<string, any> = {};
  for (const [key, value] of Object.entries(row)) {
    let snakeCol: string | undefined;
    let camelCol: string | undefined;
    if (snakeToCamel[key] !== undefined) {
      snakeCol = key;
      camelCol = snakeToCamel[key];
    } else if (reverseMap.columns[key] !== undefined) {
      camelCol = key;
      snakeCol = reverseMap.columns[key];
    }
    if (!snakeCol || !camelCol) continue;

    let finalValue = value;

    // Stringify JSON columns to match PowerSync text storage
    if (
      (reverseMap.jsonColumns.includes(camelCol) ||
        reverseMap.jsonTextColumns.includes(camelCol)) &&
      value !== null &&
      typeof value === "object" &&
      !(value instanceof Date)
    ) {
      finalValue = JSON.stringify(value);
    }

    // Convert booleans to 0/1 to match PowerSync integer storage
    if (typeof value === "boolean") {
      finalValue = value ? 1 : 0;
    }

    // Convert dates to ISO strings
    if (value instanceof Date) {
      finalValue = value.toISOString();
    }

    converted[snakeCol] = finalValue;
  }

  return converted;
}

/**
 * Query the given tables and return their data in the shared snake_case backup
 * format, plus a manifest and total record count. Shared by the normal server
 * backup and the encrypted auth-credential bundle (passkeys/TOTP).
 */
export async function collectTablesData(selectedTables: string[]): Promise<{
  tablesData: Record<
    string,
    { columns: string[]; records: Record<string, any>[] }
  >;
  manifest: BackupTableManifest[];
  totalRecords: number;
}> {
  const tablesData: Record<
    string,
    { columns: string[]; records: Record<string, any>[] }
  > = {};
  const manifest: BackupTableManifest[] = [];
  let totalRecords = 0;

  for (const tableName of selectedTables) {
    const tableMap = TABLE_COLUMN_MAPS[tableName];
    if (!tableMap) {
      manifest.push({ tableName, recordCount: 0, columns: [] });
      continue;
    }

    try {
      // Query all rows from the table
      const rows = await db.execute(
        sql.raw(BACKUP_SELECTS[tableName] ?? `SELECT * FROM "${tableName}"`),
      );

      const records: Record<string, any>[] = [];
      const rowArray = Array.isArray(rows) ? rows : (rows as any).rows || [];

      for (const row of rowArray) {
        const converted = convertRowToSnakeCase(
          row as Record<string, any>,
          tableName,
        );
        if (converted) {
          records.push(converted);
        }
      }

      // Get snake_case column names from the mapping
      const columns = Object.keys(tableMap.columns);

      tablesData[tableName] = { columns, records };
      manifest.push({ tableName, recordCount: records.length, columns });
      totalRecords += records.length;
    } catch (error: any) {
      console.error(`Failed to backup table ${tableName}:`, error.message);
      manifest.push({ tableName, recordCount: 0, columns: [] });
    }
  }

  return { tablesData, manifest, totalRecords };
}

/**
 * Generate a backup from the server's PostgreSQL database.
 * Output format matches mobile PowerSync backups exactly.
 */
export async function generateServerBackup(options: {
  selectedTables: string[];
  backupMode: BackupMode;
}): Promise<GenerateBackupResult> {
  const { tablesData, manifest, totalRecords } = await collectTablesData(
    options.selectedTables,
  );

  const payload = {
    version: 1,
    backupMode: options.backupMode,
    createdAt: new Date().toISOString(),
    deviceInfo: {
      platform: "server" as const,
      appVersion: "web",
    },
    tables: tablesData,
  };

  const buffer = Buffer.from(JSON.stringify(payload), "utf-8");

  return { buffer, manifest, totalRecords };
}
