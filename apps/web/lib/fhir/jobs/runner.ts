// lib/fhir/jobs/runner.ts
// Advances fhir_jobs one step at a time (D7). There is no worker process: the admin page calls the
// step route again and again, and every call does one bounded piece of work.
//
// Safety: a step first claims the job with one atomic UPDATE (`locked_until` null or past). Two
// callers stepping the same job at once get one claim; the other sees the job as busy and returns
// it unchanged. The claim's `locked_until` value is the fencing token: the step's result is saved
// only while the token and the status are still the ones claimed, so a step that outlived its lock
// (or a job cancelled meanwhile) can't overwrite newer state. A request that dies mid-step leaves
// the lock to expire after STEP_LOCK_MS; the next step resumes from the saved cursor.
//
// The database handle, step functions, clock and side effects are injected so tests can drive the
// runner against a scratch database with stub steps. Routes use `lib/fhir/jobs/service.ts`.

import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as schema from "@/db/schema";
import { fhirJobs, type FhirJob } from "@/db/schema/dataExchange";
import type { JobCounts, JobReport, ReportReason, StepFunction, FhirJobStatus } from "./types";
import { DEFAULT_STEP_BUDGET_MS, STEPPABLE_STATUSES, STEP_LOCK_MS } from "./types";
import { stepFor, type StepRegistry } from "./registry";

export type JobsDb = NodePgDatabase<typeof schema>;

export interface Transition {
  from: FhirJobStatus;
  to: FhirJobStatus;
}

export interface RunnerDeps {
  db: JobsDb;
  steps: StepRegistry;
  now?: () => Date;
  budgetMs?: number;
  serverUrl: string;
  /** Called once per status change a step causes (after it is saved). Errors are swallowed. */
  onTransition?: (job: FhirJob, transition: Transition) => Promise<void>;
}

export type StepOutcome =
  /** One step ran and its result is saved. */
  | "stepped"
  /** Another caller holds the job; returned as it is. */
  | "busy"
  /** Status isn't steppable (awaiting confirmation, done, …); returned as it is. */
  | "idle"
  /** The step ran but the job changed under it (cancelled, or the lock expired); not saved. */
  | "lost"
  /** The step threw; the job is now failed. */
  | "failed";

export interface StepJobResult {
  job: FhirJob;
  outcome: StepOutcome;
  transition?: Transition;
}

interface Claim {
  job: FhirJob;
  /** The claimed `locked_until`: the fencing token for the save. */
  token: Date;
  /** Status before the claim (queued becomes running on claim). */
  previousStatus: FhirJobStatus;
}

export async function loadJob(db: JobsDb, jobId: string): Promise<FhirJob | null> {
  const [job] = await db.select().from(fhirJobs).where(eq(fhirJobs.id, jobId)).limit(1);
  return job ?? null;
}

export function isLocked(job: Pick<FhirJob, "lockedUntil">, now: Date): boolean {
  return !!job.lockedUntil && job.lockedUntil.getTime() > now.getTime();
}

/**
 * Atomically lock a job whose status is one of `statuses` and that nobody holds. Postgres
 * re-checks the WHERE clause of a concurrent UPDATE after the first one commits, so exactly one of
 * two simultaneous claims returns a row. With `start`, a queued job becomes running.
 */
export async function claimJob(
  db: JobsDb,
  jobId: string,
  statuses: readonly FhirJobStatus[],
  now: Date,
  opts: { start?: boolean } = {},
): Promise<Claim | null> {
  const token = new Date(now.getTime() + STEP_LOCK_MS);
  const [prev] = await db
    .select({ status: fhirJobs.status })
    .from(fhirJobs)
    .where(eq(fhirJobs.id, jobId))
    .limit(1);
  if (!prev) return null;
  const rows = await db
    .update(fhirJobs)
    .set({
      lockedUntil: token,
      updatedAt: now,
      ...(opts.start
        ? {
            status: sql`CASE WHEN ${fhirJobs.status} = 'queued' THEN 'running'::fhir_job_status ELSE ${fhirJobs.status} END`,
            startedAt: sql`COALESCE(${fhirJobs.startedAt}, ${now.toISOString()}::timestamptz)`,
          }
        : {}),
    })
    .where(
      and(
        eq(fhirJobs.id, jobId),
        inArray(fhirJobs.status, [...statuses]),
        or(isNull(fhirJobs.lockedUntil), lt(fhirJobs.lockedUntil, now)),
      ),
    )
    .returning();
  const job = rows[0];
  if (!job) return null;
  return { job, token, previousStatus: prev.status };
}

/** Clear a lock this caller holds (no other change). */
export async function releaseJob(db: JobsDb, jobId: string, token: Date): Promise<void> {
  await db
    .update(fhirJobs)
    .set({ lockedUntil: null })
    .where(and(eq(fhirJobs.id, jobId), eq(fhirJobs.lockedUntil, token)));
}

/** Short text for the admin. Database errors can quote row values, so only their code is kept. */
export function describeStepError(err: unknown): string {
  if (err && typeof err === "object") {
    const code = (err as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return `Database error ${code}`;
  }
  if (err instanceof Error && err.message) {
    const firstLine = err.message.split("\n")[0].trim();
    return firstLine.length > 300 ? `${firstLine.slice(0, 297)}...` : firstLine;
  }
  return "Step failed";
}

/**
 * Run one step of a job, if it can be stepped and nobody else is stepping it. Returns the job as
 * it is afterwards.
 */
export async function stepJob(jobId: string, deps: RunnerDeps): Promise<StepJobResult | null> {
  const clock = deps.now ?? (() => new Date());
  const { db } = deps;
  const current = await loadJob(db, jobId);
  if (!current) return null;
  if (!STEPPABLE_STATUSES.includes(current.status)) return { job: current, outcome: "idle" };

  const claim = await claimJob(db, jobId, STEPPABLE_STATUSES, clock(), { start: true });
  if (!claim) {
    const job = (await loadJob(db, jobId)) ?? current;
    return { job, outcome: STEPPABLE_STATUSES.includes(job.status) ? "busy" : "idle" };
  }

  const { job, token } = claim;
  const claimedStatus = job.status;
  const fence = and(
    eq(fhirJobs.id, jobId),
    eq(fhirJobs.lockedUntil, token),
    eq(fhirJobs.status, claimedStatus),
  );
  const step: StepFunction | null = stepFor(job.kind, claimedStatus, deps.steps);

  let saved: FhirJob | undefined;
  let outcome: StepOutcome;
  try {
    if (!step) throw new Error("This kind of job is not available yet");
    const result = await step(job, {
      budgetMs: deps.budgetMs ?? DEFAULT_STEP_BUDGET_MS,
      now: clock,
      serverUrl: deps.serverUrl,
    });
    const nextStatus: FhirJobStatus =
      result.nextStatus ?? (result.done ? "done" : claimedStatus);
    const finishedAt = clock();
    [saved] = await db
      .update(fhirJobs)
      .set({
        cursor: result.cursor,
        counts: result.counts,
        ...(result.report ? { report: result.report as unknown as Record<string, unknown> } : {}),
        status: nextStatus,
        steps: sql`${fhirJobs.steps} + 1`,
        lockedUntil: null,
        error: result.error ?? null,
        updatedAt: finishedAt,
        ...(nextStatus === "done" ? { finishedAt } : {}),
      })
      .where(fence)
      .returning();
    outcome = "stepped";
  } catch (err) {
    // Never log the message: it can carry text from the file. The job keeps a short version.
    console.error(`[fhir-jobs] step failed for job ${jobId}: ${(err as Error)?.name ?? "Error"}`);
    const at = clock();
    [saved] = await db
      .update(fhirJobs)
      .set({
        status: "failed",
        error: describeStepError(err),
        steps: sql`${fhirJobs.steps} + 1`,
        lockedUntil: null,
        updatedAt: at,
        finishedAt: at,
      })
      .where(fence)
      .returning();
    outcome = "failed";
  }

  if (!saved) {
    const latest = (await loadJob(db, jobId)) ?? job;
    return { job: latest, outcome: "lost" };
  }

  const from = claim.previousStatus;
  const transition = saved.status !== from ? { from, to: saved.status } : undefined;
  // queued → running is bookkeeping, not an event worth a hook.
  if (transition && !(from === "queued" && transition.to === "running") && deps.onTransition) {
    try {
      await deps.onTransition(saved, transition);
    } catch (err) {
      console.error(
        `[fhir-jobs] after-step hook failed for job ${jobId}: ${(err as Error)?.name ?? "Error"}`,
      );
    }
  }
  return { job: saved, outcome, transition };
}

export interface UndoResult {
  removed: JobCounts;
  kept: ReportReason[];
}

export type UndoOutcome =
  | { ok: true; job: FhirJob; result: UndoResult }
  | { ok: false; reason: "not_found" | "wrong_status" | "busy"; job?: FhirJob };

/**
 * Undo a finished import: claims the job (so two undo clicks can't both run), removes what it
 * created through `undo`, and marks it undone with the result in `report.undo`.
 */
export async function undoJob(
  jobId: string,
  deps: { db: JobsDb; undo: (jobId: string) => Promise<UndoResult>; now?: () => Date },
): Promise<UndoOutcome> {
  const clock = deps.now ?? (() => new Date());
  const { db } = deps;
  const current = await loadJob(db, jobId);
  if (!current) return { ok: false, reason: "not_found" };
  if (current.kind !== "import_file" && current.kind !== "pull") {
    return { ok: false, reason: "wrong_status", job: current };
  }
  if (current.status !== "done") return { ok: false, reason: "wrong_status", job: current };

  const claim = await claimJob(db, jobId, ["done"], clock());
  if (!claim) {
    const job = (await loadJob(db, jobId)) ?? current;
    return { ok: false, reason: job.status === "done" ? "busy" : "wrong_status", job };
  }
  let result: UndoResult;
  try {
    result = await deps.undo(jobId);
  } catch (err) {
    await releaseJob(db, jobId, claim.token);
    throw err;
  }
  const report = {
    ...((claim.job.report as JobReport | null) ?? { byType: {} }),
    undo: { removed: result.removed, kept: result.kept, at: clock().toISOString() },
  };
  const [saved] = await db
    .update(fhirJobs)
    .set({ status: "undone", report, lockedUntil: null, updatedAt: clock() })
    .where(and(eq(fhirJobs.id, jobId), eq(fhirJobs.lockedUntil, claim.token)))
    .returning();
  return { ok: true, job: saved ?? (await loadJob(db, jobId)) ?? claim.job, result };
}
