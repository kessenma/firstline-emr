// lib/fhir/api/bulk/sweep.ts
//
// The bounded clean-up of API bulk exports (Phase 7 → Bulk export flow, RD9, RD22, Q135, Q139).
// No scheduler: bulk requests run it, at most once a minute per process, each pass touching a
// limited number of rows and objects:
//   - files of exports finished more than BULK_KEEP_H ago, and of cancelled or failed ones;
//   - exports nobody has polled for BULK_IDLE_CANCEL_MIN (they would hold the server's slots);
//   - exports of clients revoked or deleted meanwhile (cancelled, files deleted);
//   - deletion records older than DELETION_KEEP_DAYS and usage rows older than USAGE_KEEP_DAYS;
//   - (once an hour) folders under `fhir-api-export/` that no job owns any more (a backup restore
//     can replace `fhir_jobs`), once their newest file is older than BULK_KEEP_H.
// A job keeps its row and counts; only its files go.

import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { fhirApiUsage, fhirDeletedResources, fhirJobs } from "@/db/schema";
import { BULK_KEEP_H, DELETION_KEEP_DAYS, USAGE_KEEP_DAYS } from "../constants";
import { BULK_IDLE_CANCEL_MIN } from "./constants";
import {
  ACTIVE_STATUSES,
  cancelExport,
  deleteJobFiles,
  idleJobs,
  orphanedClientJobs,
  revokedClientJobs,
  type BulkDb,
} from "./jobs";
import { exportsRoot, type BulkStorage } from "./storage";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const BATCH = 50;
const ROW_BATCH = 1_000;

export interface SweepResult {
  expired: number;
  cancelledFiles: number;
  idle: number;
  revoked: number;
  deletionRecords: number;
  usageRows: number;
  orphanFolders: number;
}

/** One pass. `storage` null (no object storage): only the database parts run. */
export async function sweepApiExports(
  db: BulkDb,
  storage: BulkStorage | null,
  now: Date,
  opts: { orphans?: boolean } = {},
): Promise<SweepResult> {
  const result: SweepResult = {
    expired: 0,
    cancelledFiles: 0,
    idle: 0,
    revoked: 0,
    deletionRecords: 0,
    usageRows: 0,
    orphanFolders: 0,
  };
  const noFilesMark = sql`${fhirJobs.options}->>'filesDeletedAt' IS NULL`;

  if (storage) {
    // Finished more than BULK_KEEP_H ago (Q135).
    const expired = await db
      .select()
      .from(fhirJobs)
      .where(
        and(
          eq(fhirJobs.kind, "api_export"),
          eq(fhirJobs.status, "done"),
          lt(fhirJobs.finishedAt, new Date(now.getTime() - BULK_KEEP_H * HOUR_MS)),
          noFilesMark,
        ),
      )
      .limit(BATCH);
    for (const job of expired) {
      await deleteJobFiles(db, storage, job, now);
      result.expired++;
    }

    // Cancelled or failed, once no step can still be writing.
    const ended = await db
      .select()
      .from(fhirJobs)
      .where(
        and(
          eq(fhirJobs.kind, "api_export"),
          inArray(fhirJobs.status, ["cancelled", "failed"]),
          noFilesMark,
          or(isNull(fhirJobs.lockedUntil), lt(fhirJobs.lockedUntil, now)),
        ),
      )
      .limit(BATCH);
    for (const job of ended) {
      await deleteJobFiles(db, storage, { id: job.id, lockedUntil: null }, now);
      result.cancelledFiles++;
    }
  }

  for (const job of await idleJobs(db, new Date(now.getTime() - BULK_IDLE_CANCEL_MIN * 60_000))) {
    if (await cancelExport(db, storage, job, "idle", now)) result.idle++;
  }

  const gone = [...(await revokedClientJobs(db, BATCH)), ...(await orphanedClientJobs(db, BATCH))];
  for (const job of gone) {
    if ((ACTIVE_STATUSES as readonly string[]).includes(job.status)) {
      await cancelExport(db, storage, job, "revoked", now);
      result.revoked++;
    } else if (storage) {
      await deleteJobFiles(db, storage, job, now);
      result.revoked++;
    }
  }

  const deletionCutoff = new Date(now.getTime() - DELETION_KEEP_DAYS * DAY_MS);
  const removedRecords = await db.execute(sql`
    DELETE FROM ${fhirDeletedResources}
     WHERE ${fhirDeletedResources.id} IN (
       SELECT ${fhirDeletedResources.id} FROM ${fhirDeletedResources}
        WHERE ${fhirDeletedResources.deletedAt} < ${deletionCutoff.toISOString()}::timestamptz
        ORDER BY ${fhirDeletedResources.id}
        LIMIT ${ROW_BATCH})`);
  result.deletionRecords = removedRecords.rowCount ?? 0;

  const usageCutoff = new Date(now.getTime() - USAGE_KEEP_DAYS * DAY_MS);
  const removedUsage = await db.execute(sql`
    DELETE FROM ${fhirApiUsage}
     WHERE ctid IN (
       SELECT ctid FROM ${fhirApiUsage}
        WHERE ${fhirApiUsage.hour} < ${usageCutoff.toISOString()}::timestamptz
        LIMIT ${ROW_BATCH})`);
  result.usageRows = removedUsage.rowCount ?? 0;

  if (storage && opts.orphans) result.orphanFolders = await sweepOrphanFolders(db, storage, now);
  return result;
}

/** Folders under `fhir-api-export/` whose job is gone or already cleaned, older than BULK_KEEP_H. */
export async function sweepOrphanFolders(db: BulkDb, storage: BulkStorage, now: Date): Promise<number> {
  const root = exportsRoot(storage);
  const objects = await storage.list(root, 5_000);
  const newest = new Map<string, number>();
  for (const o of objects) {
    const folder = o.key.slice(root.length).split("/")[0];
    if (!folder) continue;
    const at = o.lastModified?.getTime() ?? 0;
    newest.set(folder, Math.max(newest.get(folder) ?? 0, at));
  }
  const cutoff = now.getTime() - BULK_KEEP_H * HOUR_MS;
  const old = [...newest.entries()].filter(([, at]) => at < cutoff).map(([folder]) => folder);
  if (!old.length) return 0;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const ids = old.filter((f) => uuid.test(f));
  const live = new Set<string>();
  if (ids.length) {
    const rows = await db
      .select({ id: fhirJobs.id })
      .from(fhirJobs)
      .where(
        and(
          inArray(fhirJobs.id, ids),
          eq(fhirJobs.kind, "api_export"),
          sql`${fhirJobs.options}->>'filesDeletedAt' IS NULL`,
        ),
      );
    for (const r of rows) live.add(r.id);
  }
  let removed = 0;
  for (const folder of old.slice(0, BATCH)) {
    if (live.has(folder)) continue; // the expiry rule above handles jobs that still exist
    try {
      await storage.removePrefix(`${root}${folder}/`);
      removed++;
    } catch {
      console.error("[fhir-api] could not delete a leftover bulk export folder");
    }
  }
  return removed;
}

// ── Throttle (per process) ──

const SWEEP_EVERY_MS = 60_000;
const ORPHANS_EVERY_MS = HOUR_MS;
let lastSweep = 0;
let lastOrphans = 0;
let running: Promise<unknown> | null = null;

/** Runs a pass when the last one in this process was over a minute ago. Never throws. */
export async function maybeSweep(db: BulkDb, storage: () => Promise<BulkStorage | null>, now: Date): Promise<void> {
  if (running || now.getTime() - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now.getTime();
  const orphans = now.getTime() - lastOrphans >= ORPHANS_EVERY_MS;
  if (orphans) lastOrphans = now.getTime();
  running = (async () => {
    try {
      await sweepApiExports(db, await storage(), now, { orphans });
    } catch (err) {
      console.error("[fhir-api] bulk sweep failed:", err instanceof Error ? err.name : "error");
    } finally {
      running = null;
    }
  })();
  await running;
}

/** Tests: forget when the last pass ran. */
export function resetSweepThrottle(): void {
  lastSweep = 0;
  lastOrphans = 0;
}
