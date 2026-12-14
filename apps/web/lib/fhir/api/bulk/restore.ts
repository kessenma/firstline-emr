// lib/fhir/api/bulk/restore.ts
//
// The backup-restore hook for API bulk exports (Phase 7, RD10, RD14). Called by
// lib/backup/restoreService.ts around every restore:
//   - before: running `api_export` jobs are cancelled and their files deleted (what they read
//     would mix old and new data);
//   - after: running exports a restored `fhir_jobs` brought back are cancelled too, and one
//     `restore` row goes into data_exchange_log, dated when the restore started. A later `_since`
//     earlier than that row exports everything, with an information line (RD10).
// Done exports keep their files (they hold what was there when they ran) until the sweep.

import { inArray, and, eq } from "drizzle-orm";
import { dataExchangeLog, fhirJobs } from "@/db/schema";
import { ACTIVE_STATUSES, cancelExport, type BulkDb } from "./jobs";
import type { BulkStorage } from "./storage";

export interface RestoreHookDeps {
  db: BulkDb;
  /** Null when object storage isn't configured. */
  storage: BulkStorage | null;
}

async function defaultDeps(): Promise<RestoreHookDeps> {
  const [{ db }, { storageConfigured }, { storageServiceBulkStorage }] = await Promise.all([
    import("@/db"),
    import("../../jobs/files"),
    import("./storage"),
  ]);
  return { db: db as unknown as BulkDb, storage: storageConfigured() ? await storageServiceBulkStorage() : null };
}

async function cancelRunning(deps: RestoreHookDeps, now: Date): Promise<number> {
  const jobs = await deps.db
    .select()
    .from(fhirJobs)
    .where(and(eq(fhirJobs.kind, "api_export"), inArray(fhirJobs.status, [...ACTIVE_STATUSES])))
    .limit(1_000);
  let n = 0;
  for (const job of jobs) if (await cancelExport(deps.db, deps.storage, job, "restore", now)) n++;
  return n;
}

/** Before a restore writes anything. Never throws (a restore must not fail on this). */
export async function beforeRestoreApiExports(deps?: RestoreHookDeps, now: Date = new Date()): Promise<number> {
  try {
    return await cancelRunning(deps ?? (await defaultDeps()), now);
  } catch (err) {
    console.error("[fhir-api] restore hook (before) failed:", err instanceof Error ? err.name : "error");
    return 0;
  }
}

/**
 * After the restore. `startedAt` dates the `restore` row: a `_since` before the restore began is
 * treated as before it. Never throws.
 */
export async function afterRestoreApiExports(
  startedAt: Date,
  cancelledBefore: number,
  deps?: RestoreHookDeps,
  now: Date = new Date(),
): Promise<void> {
  try {
    const d = deps ?? (await defaultDeps());
    const cancelled = cancelledBefore + (await cancelRunning(d, now));
    await d.db.insert(dataExchangeLog).values({
      action: "restore",
      outcome: "succeeded",
      counts: { apiExportsCancelled: cancelled },
      detail: "backup restore",
      createdAt: startedAt,
    });
  } catch (err) {
    console.error("[fhir-api] restore hook (after) failed:", err instanceof Error ? err.name : "error");
  }
}
