// lib/fhir/api/bulk/jobs.ts
//
// The `fhir_jobs` side of API bulk exports (Phase 7, RD9, RD12, RD13): starting one within the
// limits (one running per client, two per server), the poll budget, cancelling, forgetting and
// deleting files, and the log rows. A job's files are everything under its storage prefix
// (storage.ts), so removing them is one prefix delete; `options.filesDeletedAt` records it.

import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { dataExchangeLog, fhirApiClients, fhirJobs, type FhirJob } from "@/db/schema";
import type { JobsDb } from "../../jobs/runner";
import type { ApiExportOptions } from "../api";
import { BULK_PER_CLIENT, BULK_PER_SERVER, POLL_MIN_S } from "../constants";
import { BULK_BUSY_RETRY_AFTER_S } from "./constants";
import type { ApiClient, ExportLevel } from "../types";
import { jobPrefix, type BulkStorage } from "./storage";

export type BulkDb = JobsDb;

/** Statuses of an export still running (they count against the limits). */
export const ACTIVE_STATUSES = ["queued", "running"] as const;

/** What the kick-off stores in `fhir_jobs.options`, plus what later requests add. */
export interface StoredExportOptions extends ApiExportOptions {
  /** Content-free information lines for the manifest's `error` file. */
  notes: string[];
  /** The client asked with `_since` (the manifest then has a `deleted` key, S9). */
  askedSince: boolean;
  /** Last status poll (RD12: polls closer than POLL_MIN_S get 429). */
  lastPollAt?: string;
  /** When the job's files were deleted (24 h, DELETE, revoke, cancel, restore). */
  filesDeletedAt?: string;
}

export function optionsOf(job: Pick<FhirJob, "options">): StoredExportOptions {
  return (job.options ?? {}) as unknown as StoredExportOptions;
}

// ── Log (RD13) ──

export type ExportLogEvent = "started" | "finished" | "failed" | "cancelled";

/** One data_exchange_log row: counts and a fixed detail only, never patient content. */
export async function logApiExport(
  db: BulkDb,
  entry: {
    event: ExportLogEvent;
    jobId: string;
    clientId: string | null;
    counts?: Record<string, number> | null;
    detail?: string | null;
  },
): Promise<void> {
  const outcome =
    entry.event === "started" ? "started" : entry.event === "finished" ? "succeeded" : entry.event === "failed" ? "failed" : "partial";
  try {
    await db.insert(dataExchangeLog).values({
      action: entry.event === "cancelled" ? "cancel" : "api_export",
      outcome,
      apiClientId: entry.clientId,
      jobId: entry.jobId,
      counts: entry.counts ?? null,
      detail: entry.event === "cancelled" ? `api_export ${entry.detail ?? ""}`.trim() : (entry.detail ?? null),
    });
  } catch {
    console.error("[fhir-api] could not write the exchange log for a bulk export");
  }
}

// ── Start (RD12) ──

export type StartResult = { ok: true; job: FhirJob } | { ok: false; retryAfterS: number };

/**
 * Creates the job if the client has no export running and the server fewer than two. One
 * transaction-scoped advisory lock serialises kick-offs across processes, so two kick-offs at
 * once can't both pass the count.
 */
export async function startExport(
  db: BulkDb,
  args: { client: Pick<ApiClient, "id">; level: ExportLevel; options: StoredExportOptions; now: Date },
): Promise<StartResult> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fhir_api_bulk_kickoff'))`);
    const result = await tx.execute(sql`
      SELECT count(*) FILTER (WHERE ${fhirJobs.apiClientId} = ${args.client.id})::int AS mine,
             count(*)::int AS all
        FROM ${fhirJobs}
       WHERE ${fhirJobs.kind} = 'api_export' AND ${fhirJobs.status} IN ('queued', 'running')`);
    const row = (result.rows as Array<{ mine: number; all: number }>)[0] ?? { mine: 0, all: 0 };
    if (row.mine >= BULK_PER_CLIENT || row.all >= BULK_PER_SERVER) {
      return { ok: false as const, retryAfterS: BULK_BUSY_RETRY_AFTER_S };
    }
    const [job] = await tx
      .insert(fhirJobs)
      .values({
        kind: "api_export",
        status: "queued",
        apiClientId: args.client.id,
        options: args.options as unknown as Record<string, unknown>,
        createdAt: args.now,
        updatedAt: args.now,
      })
      .returning();
    return { ok: true as const, job };
  });
}

// ── Reads ──

/** The job, only when it is an API export of this client (else null: the caller answers 404). */
export async function loadClientJob(db: BulkDb, jobId: string, clientId: string): Promise<FhirJob | null> {
  const [job] = await db
    .select()
    .from(fhirJobs)
    .where(and(eq(fhirJobs.id, jobId), eq(fhirJobs.kind, "api_export"), eq(fhirJobs.apiClientId, clientId)))
    .limit(1);
  return job ?? null;
}

/** The client a job belongs to now (null when deleted); revoked clients are returned too. */
export async function loadJobClient(db: BulkDb, clientId: string | null): Promise<ApiClient | null> {
  if (!clientId) return null;
  const [row] = await db
    .select({
      id: fhirApiClients.id,
      name: fhirApiClients.name,
      resourceTypes: fhirApiClients.resourceTypes,
      bulkAllowed: fhirApiClients.bulkAllowed,
      patientScope: fhirApiClients.patientScope,
      missionIds: fhirApiClients.missionIds,
      revokedAt: fhirApiClients.revokedAt,
    })
    .from(fhirApiClients)
    .where(eq(fhirApiClients.id, clientId))
    .limit(1);
  if (!row) return null;
  return { ...row, resourceTypes: row.resourceTypes as ApiClient["resourceTypes"], missionIds: row.missionIds ?? [] };
}

/** The last backup restore (its `restore` log row), for `_since` (RD10). */
export async function lastRestoreAt(db: BulkDb): Promise<Date | null> {
  const result = await db.execute(
    sql`SELECT max(${dataExchangeLog.createdAt}) AS at FROM ${dataExchangeLog} WHERE ${dataExchangeLog.action} = 'restore'`,
  );
  const at = (result.rows as Array<{ at: Date | string | null }>)[0]?.at;
  return at ? new Date(at) : null;
}

// ── Polls (RD12) ──

/**
 * Takes the poll slot: true when the last poll was at least POLL_MIN_S ago (or never). One
 * UPDATE, so two processes can't both take it.
 */
export async function takePoll(db: BulkDb, jobId: string, now: Date): Promise<boolean> {
  const earliest = new Date(now.getTime() - POLL_MIN_S * 1000);
  const rows = await db
    .update(fhirJobs)
    .set({
      options: sql`jsonb_set(coalesce(${fhirJobs.options}, '{}'::jsonb), '{lastPollAt}', to_jsonb(${now.toISOString()}::text))`,
    })
    .where(
      and(
        eq(fhirJobs.id, jobId),
        or(
          sql`${fhirJobs.options}->>'lastPollAt' IS NULL`,
          sql`(${fhirJobs.options}->>'lastPollAt')::timestamptz <= ${earliest.toISOString()}::timestamptz`,
        ),
      ),
    )
    .returning({ id: fhirJobs.id });
  return rows.length > 0;
}

// ── Files, cancel, forget ──

/** Marks the job's files deleted (status and manifest answer 404 from then on). */
async function markFilesDeleted(db: BulkDb, jobId: string, now: Date): Promise<void> {
  await db
    .update(fhirJobs)
    .set({
      options: sql`jsonb_set(coalesce(${fhirJobs.options}, '{}'::jsonb), '{filesDeletedAt}', to_jsonb(${now.toISOString()}::text))`,
    })
    .where(eq(fhirJobs.id, jobId));
}

/**
 * Deletes everything under the job's prefix. When a step may still be writing (the job is
 * locked), the mark is left off so the sweep deletes again once the lock has passed.
 */
export async function deleteJobFiles(
  db: BulkDb,
  storage: BulkStorage,
  job: Pick<FhirJob, "id" | "lockedUntil">,
  now: Date,
): Promise<void> {
  try {
    await storage.removePrefix(jobPrefix(storage, job.id));
  } catch {
    console.error("[fhir-api] could not delete a bulk export's files");
    return;
  }
  const stepMayWrite = !!job.lockedUntil && job.lockedUntil.getTime() > now.getTime();
  if (!stepMayWrite) await markFilesDeleted(db, job.id, now);
}

export type CancelReason = "client" | "revoked" | "restore" | "idle";

/**
 * Cancels a running export (status cancelled; a step still running loses its save through the
 * runner's fence) and deletes its files. Returns false when it wasn't running.
 */
export async function cancelExport(
  db: BulkDb,
  storage: BulkStorage | null,
  job: Pick<FhirJob, "id" | "apiClientId" | "lockedUntil" | "counts">,
  reason: CancelReason,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .update(fhirJobs)
    .set({ status: "cancelled", finishedAt: now, updatedAt: now, error: `Cancelled (${reason})` })
    .where(and(eq(fhirJobs.id, job.id), inArray(fhirJobs.status, [...ACTIVE_STATUSES])))
    .returning({ id: fhirJobs.id, lockedUntil: fhirJobs.lockedUntil });
  if (storage) await deleteJobFiles(db, storage, { id: job.id, lockedUntil: rows[0]?.lockedUntil ?? job.lockedUntil }, now);
  if (!rows.length) return false;
  await logApiExport(db, {
    event: "cancelled",
    jobId: job.id,
    clientId: job.apiClientId,
    counts: (job.counts as Record<string, number> | null) ?? null,
    detail: reason,
  });
  return true;
}

/**
 * Revoking a client (P7-D's revoke, and the sweep for clients revoked or deleted meanwhile): its
 * running exports are cancelled and every file of its exports deleted (edge case "Revoked
 * mid-export"). Returns the number of jobs touched.
 */
export async function cancelClientExports(
  db: BulkDb,
  storage: BulkStorage | null,
  clientId: string,
  now: Date = new Date(),
): Promise<number> {
  const jobs = await db
    .select()
    .from(fhirJobs)
    .where(
      and(
        eq(fhirJobs.kind, "api_export"),
        eq(fhirJobs.apiClientId, clientId),
        sql`${fhirJobs.options}->>'filesDeletedAt' IS NULL`,
      ),
    )
    .limit(100);
  for (const job of jobs) {
    if ((ACTIVE_STATUSES as readonly string[]).includes(job.status)) {
      await cancelExport(db, storage, job, "revoked", now);
    } else if (storage) {
      await deleteJobFiles(db, storage, job, now);
    }
  }
  return jobs.length;
}

/** Jobs whose client is gone (deleted: `api_client_id` set null) and whose files are still there. */
export async function orphanedClientJobs(db: BulkDb, limit = 50): Promise<FhirJob[]> {
  return db
    .select()
    .from(fhirJobs)
    .where(
      and(
        eq(fhirJobs.kind, "api_export"),
        isNull(fhirJobs.apiClientId),
        or(
          inArray(fhirJobs.status, [...ACTIVE_STATUSES]),
          sql`${fhirJobs.options}->>'filesDeletedAt' IS NULL`,
        ),
      ),
    )
    .limit(limit);
}

/** Exports of revoked clients still running or holding files. */
export async function revokedClientJobs(db: BulkDb, limit = 50): Promise<FhirJob[]> {
  const rows = await db
    .select({ job: fhirJobs })
    .from(fhirJobs)
    .innerJoin(fhirApiClients, eq(fhirApiClients.id, fhirJobs.apiClientId))
    .where(
      and(
        eq(fhirJobs.kind, "api_export"),
        sql`${fhirApiClients.revokedAt} IS NOT NULL`,
        or(
          inArray(fhirJobs.status, [...ACTIVE_STATUSES]),
          sql`${fhirJobs.options}->>'filesDeletedAt' IS NULL`,
        ),
      ),
    )
    .limit(limit);
  return rows.map((r) => r.job);
}

/** Cleans up one job of a revoked or deleted client (called when its poll gets 401). */
export async function cleanupIfClientGone(
  db: BulkDb,
  storage: BulkStorage | null,
  jobId: string,
  now: Date,
): Promise<void> {
  const [job] = await db
    .select()
    .from(fhirJobs)
    .where(and(eq(fhirJobs.id, jobId), eq(fhirJobs.kind, "api_export")))
    .limit(1);
  if (!job) return;
  const client = await loadJobClient(db, job.apiClientId);
  if (client && !client.revokedAt) return;
  if ((ACTIVE_STATUSES as readonly string[]).includes(job.status)) {
    await cancelExport(db, storage, job, "revoked", now);
  } else if (storage && !optionsOf(job).filesDeletedAt) {
    await deleteJobFiles(db, storage, job, now);
  }
}

/** Jobs not stepped (polled) for a while: cancelled so they don't hold the server's slots. */
export async function idleJobs(db: BulkDb, before: Date, limit = 20): Promise<FhirJob[]> {
  return db
    .select()
    .from(fhirJobs)
    .where(
      and(
        eq(fhirJobs.kind, "api_export"),
        inArray(fhirJobs.status, [...ACTIVE_STATUSES]),
        lt(sql`coalesce((${fhirJobs.options}->>'lastPollAt')::timestamptz, ${fhirJobs.createdAt})`, before),
        or(isNull(fhirJobs.lockedUntil), lt(fhirJobs.lockedUntil, before)),
      ),
    )
    .limit(limit);
}
