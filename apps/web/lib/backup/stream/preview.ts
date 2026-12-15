// apps/web/lib/backup/stream/preview.ts
// The restore preview (per table: records, how many are already here, a few
// samples), computed while the backup file is read once as a stream.

import type { RestorePreviewTable } from "@firstline/shared/admin";
import type { ScannedTable } from "../parts/jsonScan";
import { RECORD_BATCH, scanBackupRecords, type BackupSource } from "./backupFile";

/** How many of these ids the table already has. Throwing counts as none. */
export type CountExisting = (tableName: string, ids: unknown[]) => Promise<number>;

const SAMPLES = 3;

interface Tally {
  existing: number;
  countFailed: boolean;
  samples: unknown[];
}

export async function previewBackupFile(
  source: BackupSource,
  countExisting: CountExisting,
  batchSize = RECORD_BATCH,
): Promise<RestorePreviewTable[]> {
  // Keyed by the scanner's table object: a table listed twice counts its last copy, as JSON.parse does.
  const tallies = new Map<ScannedTable, Tally>();

  const summary = await scanBackupRecords(
    source,
    async (table, records) => {
      let tally = tallies.get(table);
      if (!tally) {
        tally = { existing: 0, countFailed: false, samples: [] };
        tallies.set(table, tally);
      }
      for (const r of records) {
        if (tally.samples.length >= SAMPLES) break;
        tally.samples.push(r);
      }
      const ids = records.map((r: any) => r.id).filter(Boolean);
      if (ids.length === 0 || tally.countFailed) return;
      try {
        tally.existing += await countExisting(table.tableName, ids);
      } catch {
        // Table might not exist or other error — just report 0
        tally.countFailed = true;
        tally.existing = 0;
      }
    },
    batchSize,
  );

  return summary.tables.map((table) => {
    const tally = tallies.get(table);
    const existingCount = tally && !tally.countFailed ? tally.existing : 0;
    return {
      tableName: table.tableName,
      recordCount: table.recordCount,
      existingCount,
      newCount: table.recordCount - existingCount,
      conflictCount: existingCount,
      sampleRecords: (tally?.samples ?? []) as Record<string, any>[],
    };
  });
}
