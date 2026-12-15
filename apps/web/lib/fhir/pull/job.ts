// lib/fhir/pull/job.ts
// Creating a pull job (remote/api.ts → POST /connection/pull; P3-D's route calls this after its own
// session and admin checks) and what happens when one finishes (recordPullDone).

import { and, eq, gte, inArray } from "drizzle-orm";
import { db as appDb } from "@/db";
import { missions } from "@/db/schema";
import { dataExchangeLog, fhirConnections, fhirJobs, type FhirJob } from "@/db/schema/dataExchange";
import { storageService } from "@/lib/storage";
import type { JobView } from "../jobs/api";
import { JobApiError } from "../jobs/confirm";
import { storageConfigured } from "../jobs/files";
import type { JobsDb } from "../jobs/runner";
import type { JobReport } from "../jobs/types";
import { numericCounts, toJobView } from "../jobs/view";
import { isConfigured, SecretsNotConfiguredError } from "../secrets";
import { connectionSystem } from "../send/step";
import { markConnectionPulled } from "./db";
import type { PullJobOptions } from "./types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Statuses during which another pull may not start. */
export const PULL_BUSY_STATUSES = ["queued", "running", "awaiting_confirmation", "applying"] as const;

export interface PullActor {
  userId: string;
  name: string | null;
  /** The command-line key that started it (Phase 8, CD9). */
  cli?: { keyId: string };
}

export interface CreatePullOptions {
  /** Pull everything again, ignoring the last pull time. */
  full?: boolean;
  /** Mission for patients the pull creates (as with a file import); empty for none. */
  missionId?: unknown;
  db?: JobsDb;
}

function dbOf(db?: JobsDb): JobsDb {
  return db ?? (appDb as unknown as JobsDb);
}

/** The job's object prefix: next to file imports' uploads, so the same clean-up applies. */
export function pullPrefix(jobId: string): string {
  return `${storageService.getEnvironmentPrefix()}/data-exchange/uploads/${jobId}/pull`;
}

/** One data_exchange_log row (D19), written the way jobs/service.ts logExchange writes them. */
export async function logPull(
  db: JobsDb,
  actor: { userId: string | null; name: string | null; cli?: { keyId: string } } | null,
  entry: {
    outcome: "succeeded" | "failed" | "started" | "partial";
    jobId: string;
    connectionId: string | null;
    counts?: Record<string, unknown> | null;
    detail?: string | null;
  },
): Promise<void> {
  try {
    await db.insert(dataExchangeLog).values({
      action: "pull",
      outcome: entry.outcome,
      userId: actor?.userId ?? null,
      userName: actor?.name ?? null,
      cliKeyId: actor?.cli?.keyId ?? null,
      connectionId: entry.connectionId,
      jobId: entry.jobId,
      counts: entry.counts ? numericCounts(entry.counts) : null,
      detail: entry.detail ?? null,
    });
  } catch {
    console.error(`[fhir-pull] could not write the exchange log for job ${entry.jobId}`);
  }
}

/**
 * Create a pull job, stepped with the Phase 2 job routes (/jobs/{id}/step, /confirm, /undo) like
 * a file import. Throws SecretsNotConfiguredError without FHIR_CONNECTION_KEY (the route answers
 * 503 with the setting) and JobApiError otherwise.
 */
export async function createPullJob(actor: PullActor, opts: CreatePullOptions = {}): Promise<JobView> {
  const d = dbOf(opts.db);
  if (!isConfigured()) throw new SecretsNotConfiguredError();
  if (!storageConfigured()) {
    throw new JobApiError(400, "Object storage is not set up on this server, so pulled files can't be stored");
  }
  if (opts.full !== undefined && typeof opts.full !== "boolean") throw new JobApiError(400, "full must be true or false");

  let missionId: string | null = null;
  if (typeof opts.missionId === "string" && opts.missionId.trim() !== "") {
    missionId = opts.missionId.trim();
    if (!UUID_RE.test(missionId)) throw new JobApiError(400, "Unknown mission");
    const [m] = await d.select({ id: missions.id }).from(missions).where(eq(missions.id, missionId)).limit(1);
    if (!m) throw new JobApiError(400, "Unknown mission");
  } else if (opts.missionId !== undefined && opts.missionId !== null && typeof opts.missionId !== "string") {
    throw new JobApiError(400, "Unknown mission");
  }

  const jobId = crypto.randomUUID();
  const { job, connectionId, since } = await d.transaction(async (tx) => {
    // Locking the one connection row makes two simultaneous "Pull" clicks start one job.
    const [connection] = await tx.select().from(fhirConnections).limit(1).for("update");
    if (!connection) throw new JobApiError(409, "Connect an OpenEMR server first");
    if (!connection.pullClientId || !connection.pullPrivateKeyEnc) {
      throw new JobApiError(409, "Pulling isn't set up for this connection");
    }
    const [busy] = await tx
      .select({ id: fhirJobs.id })
      .from(fhirJobs)
      .where(and(eq(fhirJobs.kind, "pull"), inArray(fhirJobs.status, [...PULL_BUSY_STATUSES])))
      .limit(1);
    if (busy) throw new JobApiError(409, "A pull is already in progress; finish or cancel it first");

    const since = opts.full ? null : (connection.lastPullAt?.toISOString() ?? null);
    const options: PullJobOptions = {
      since,
      connectionId: connection.id,
      sourceSystem: connectionSystem(connection),
      missionId,
    };
    const [job] = await tx
      .insert(fhirJobs)
      .values({
        id: jobId,
        kind: "pull",
        createdById: actor.userId,
        cliKeyId: actor.cli?.keyId ?? null,
        connectionId: connection.id,
        fileKey: pullPrefix(jobId),
        options: options as unknown as Record<string, unknown>,
      })
      .returning();
    return { job, connectionId: connection.id, since };
  });

  await logPull(d, actor, {
    outcome: "started",
    jobId,
    connectionId,
    counts: { full: since ? 0 : 1 },
    detail: since ? "changes since the last pull" : "everything",
  });
  return toJobView(job, actor.name, new Date());
}

/**
 * Call once a pull job reaches done (the runner's after-step hook; see the P3-B report): moves the
 * connection's last pull time to the export's server time, so the next pull asks only for what
 * changed since, and puts the pull summary back on the report (the import's apply step replaces
 * the report without it). Safe to call twice and for any job (other kinds are ignored).
 */
export async function recordPullDone(job: FhirJob, db?: JobsDb): Promise<void> {
  if (job.kind !== "pull" || job.status !== "done") return;
  const d = dbOf(db);
  const options = (job.options ?? {}) as unknown as PullJobOptions;
  const connectionId = options.connectionId ?? job.connectionId;
  if (connectionId) {
    await markConnectionPulled(d, connectionId, options.transactionTime ?? null, new Date());
  }
  const report = job.report as JobReport | null;
  if (options.pull && report && !report.pull) {
    await d
      .update(fhirJobs)
      .set({ report: { ...report, pull: options.pull } as unknown as Record<string, unknown> })
      .where(eq(fhirJobs.id, job.id));
  }
}

/**
 * Call after a pull job is undone (jobs/service.ts undoImportJob): what it brought in is gone, so
 * the next pull must ask for it again. When the connection's last pull time is this job's or later
 * (a later pull that found nothing can't be undone, but it still moved the time on), it goes back
 * to the time this job started from (null = the next pull takes everything). Asking again for
 * records a later pull already brought only shows them as already here.
 */
export async function recordPullUndone(job: Pick<FhirJob, "kind" | "options" | "connectionId">, db?: JobsDb): Promise<void> {
  if (job.kind !== "pull") return;
  const d = dbOf(db);
  const options = (job.options ?? {}) as unknown as PullJobOptions;
  const connectionId = options.connectionId ?? job.connectionId;
  const mine = options.transactionTime ? new Date(options.transactionTime) : null;
  if (!connectionId || !mine || Number.isNaN(mine.getTime())) return;
  const before = options.since ? new Date(options.since) : null;
  await d
    .update(fhirConnections)
    .set({ lastPullAt: before, updatedAt: new Date() })
    .where(and(eq(fhirConnections.id, connectionId), gte(fhirConnections.lastPullAt, mine)));
}
