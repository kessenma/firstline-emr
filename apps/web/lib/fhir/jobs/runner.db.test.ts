// Runner against a real Postgres: claiming, resuming after a dead request, concurrent steps,
// fencing, failures and undo. Runs only when JOBS_TEST_DATABASE_URL points at a scratch database
// built with `bun scripts/check-migrations.ts --apply` (it needs fhir_jobs). It creates and
// deletes its own fhir_jobs rows; never point it at a shared or deployed database.
//
//   JOBS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/jobs
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { inArray } from "drizzle-orm";
import * as schema from "@/db/schema";
import { fhirJobs, type FhirJob } from "@/db/schema/dataExchange";
import { claimJob, loadJob, stepJob, undoJob, type JobsDb, type RunnerDeps, type Transition } from "./runner";
import type { StepFunction } from "./types";
import { STEP_LOCK_MS } from "./types";
import type { StepRegistry } from "./registry";

const url = process.env.JOBS_TEST_DATABASE_URL;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A step that "applies" items [i, i+per) into `applied` (counting every application), keeping
 * its position in the cursor and the total in counts, like a real batch writer.
 */
function batchStep(total: number, per: number, applied: Map<number, number>, delayMs = 0): StepFunction {
  return async (job) => {
    const from = (job.cursor?.next as number | undefined) ?? 0;
    if (delayMs) await sleep(delayMs);
    const to = Math.min(from + per, total);
    for (let i = from; i < to; i++) applied.set(i, (applied.get(i) ?? 0) + 1);
    const done = to >= total;
    return { cursor: { next: to }, done, counts: { items: to } };
  };
}

describe.skipIf(!url)("job runner on a scratch database", () => {
  let pool: Pool;
  let db: JobsDb;
  const created: string[] = [];

  async function newJob(values: Partial<typeof fhirJobs.$inferInsert> = {}): Promise<FhirJob> {
    const [job] = await db
      .insert(fhirJobs)
      .values({ kind: "export_all", ...values })
      .returning();
    created.push(job.id);
    return job;
  }

  function deps(steps: Partial<StepRegistry>, extra: Partial<RunnerDeps> = {}): RunnerDeps {
    const none: StepFunction = async () => {
      throw new Error("unexpected step");
    };
    return {
      db,
      steps: { exportAll: none, importPlan: none, importApply: none, ...steps },
      serverUrl: "http://localhost",
      budgetMs: 1000,
      ...extra,
    };
  }

  beforeAll(() => {
    pool = new Pool({ connectionString: url, max: 12 });
    db = drizzle(pool, { schema }) as unknown as JobsDb;
  });

  afterAll(async () => {
    if (created.length) await db.delete(fhirJobs).where(inArray(fhirJobs.id, created));
    await pool?.end();
  });

  test("a job driven only by repeated step calls completes", async () => {
    const applied = new Map<number, number>();
    const transitions: Transition[] = [];
    const job = await newJob();
    const d = deps(
      { exportAll: batchStep(10, 3, applied) },
      { onTransition: async (_j, t) => void transitions.push(t) },
    );
    let calls = 0;
    let current = job;
    while (current.status !== "done" && calls < 20) {
      const r = await stepJob(job.id, d);
      current = r!.job;
      calls++;
    }
    expect(current.status).toBe("done");
    expect(calls).toBe(4);
    expect(current.steps).toBe(4);
    expect(current.counts).toEqual({ items: 10 });
    expect(current.startedAt).not.toBeNull();
    expect(current.finishedAt).not.toBeNull();
    expect(current.lockedUntil).toBeNull();
    expect([...applied.values()].every((n) => n === 1)).toBe(true);
    expect(applied.size).toBe(10);
    // queued → running is bookkeeping; the hook hears only the end.
    expect(transitions).toEqual([{ from: "running", to: "done" }]);
    // A finished job is returned as it is.
    expect((await stepJob(job.id, d))!.outcome).toBe("idle");
  });

  test("concurrent step calls never apply the same batch twice", async () => {
    const applied = new Map<number, number>();
    const job = await newJob({ kind: "import_file", status: "applying" });
    const d = deps({ importApply: batchStep(40, 4, applied, 30) });
    const outcomes: string[] = [];
    // Ten "browsers" stepping the same job until it is done.
    await Promise.all(
      Array.from({ length: 10 }, async () => {
        for (let i = 0; i < 200; i++) {
          const r = await stepJob(job.id, d);
          outcomes.push(r!.outcome);
          if (r!.job.status === "done") return;
          if (r!.outcome === "busy") await sleep(5);
        }
      }),
    );
    const final = await loadJob(db, job.id);
    expect(final!.status).toBe("done");
    expect(final!.counts).toEqual({ items: 40 });
    expect(applied.size).toBe(40);
    expect([...applied.values()].every((n) => n === 1)).toBe(true);
    expect(outcomes.filter((o) => o === "stepped").length).toBe(10);
    expect(final!.steps).toBe(10);
    expect(outcomes).toContain("busy");
    expect(outcomes).not.toContain("lost");
  });

  test("two claims at the same instant: exactly one wins", async () => {
    for (let round = 0; round < 20; round++) {
      const job = await newJob({ status: "running" });
      const now = new Date();
      const claims = await Promise.all(
        Array.from({ length: 6 }, () => claimJob(db, job.id, ["running"], now)),
      );
      expect(claims.filter(Boolean).length).toBe(1);
    }
  });

  test("a request that died mid-step: busy until the lock expires, then resumes from the cursor", async () => {
    const applied = new Map<number, number>();
    const job = await newJob();
    let clock = new Date();
    const d = deps({ exportAll: batchStep(9, 3, applied) }, { now: () => clock });
    await stepJob(job.id, d); // items 0-2 saved
    // Another request claims and dies before saving (its work is lost with it).
    const dead = await claimJob(db, job.id, ["running"], clock, { start: true });
    expect(dead).not.toBeNull();
    const busy = await stepJob(job.id, d);
    expect(busy!.outcome).toBe("busy");
    expect(busy!.job.counts).toEqual({ items: 3 });
    clock = new Date(clock.getTime() + STEP_LOCK_MS + 1000);
    let r = await stepJob(job.id, d);
    expect(r!.outcome).toBe("stepped");
    while (r!.job.status !== "done") r = await stepJob(job.id, d);
    expect(r!.job.counts).toEqual({ items: 9 });
    expect([...applied.values()].every((n) => n === 1)).toBe(true);
  });

  test("a step whose job was cancelled meanwhile isn't saved", async () => {
    const applied = new Map<number, number>();
    const job = await newJob({ status: "running" });
    const slow = batchStep(9, 3, applied, 150);
    const pending = stepJob(job.id, deps({ exportAll: slow }));
    await sleep(50);
    await pool.query("UPDATE fhir_jobs SET status = 'cancelled', locked_until = NULL WHERE id = $1", [job.id]);
    const r = await pending;
    expect(r!.outcome).toBe("lost");
    expect(r!.job.status).toBe("cancelled");
    expect(r!.job.cursor).toBeNull();
    expect(r!.job.steps).toBe(0);
  });

  test("a step that throws fails the job with a short, content-free reason", async () => {
    const job = await newJob();
    const transitions: Transition[] = [];
    const boom: StepFunction = async () => {
      throw Object.assign(new Error('Key (mrn)=(MRN-1) already exists'), { code: "23505" });
    };
    const r = await stepJob(job.id, deps({ exportAll: boom }, { onTransition: async (_j, t) => void transitions.push(t) }));
    expect(r!.outcome).toBe("failed");
    expect(r!.job.status).toBe("failed");
    expect(r!.job.error).toBe("Database error 23505");
    expect(r!.job.lockedUntil).toBeNull();
    expect(transitions).toEqual([{ from: "queued", to: "failed" }]);
  });

  test("pull and send jobs fail with 'not available yet'", async () => {
    const job = await newJob({ kind: "pull" });
    const r = await stepJob(job.id, deps({}));
    expect(r!.job.status).toBe("failed");
    expect(r!.job.error).toBe("This kind of job is not available yet");
  });

  test("an import plan parks at awaiting_confirmation and stays there until confirmed", async () => {
    const job = await newJob({ kind: "import_file" });
    const transitions: Transition[] = [];
    const plan: StepFunction = async () => ({
      cursor: { planned: true },
      done: true,
      counts: { Patient: 2 },
      nextStatus: "awaiting_confirmation",
      report: { byType: {} },
    });
    const d = deps({ importPlan: plan }, { onTransition: async (_j, t) => void transitions.push(t) });
    const r = await stepJob(job.id, d);
    expect(r!.job.status).toBe("awaiting_confirmation");
    expect(r!.job.finishedAt).toBeNull();
    expect(r!.job.report).toEqual({ byType: {} });
    expect((await stepJob(job.id, d))!.outcome).toBe("idle");
    expect(transitions).toEqual([{ from: "queued", to: "awaiting_confirmation" }]);
  });

  test("undo: only a done import, only once", async () => {
    const job = await newJob({ kind: "import_file", status: "done", report: { byType: {} } });
    let undoCalls = 0;
    const undo = async () => {
      undoCalls++;
      await sleep(80);
      return { removed: { Patient: 2 }, kept: [{ code: "edited_here", message: "Edited since import", count: 1 }] };
    };
    const [a, b] = await Promise.all([undoJob(job.id, { db, undo }), undoJob(job.id, { db, undo })]);
    expect(undoCalls).toBe(1);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    const loser = a.ok ? b : a;
    expect(loser.ok === false && loser.reason).toBe("busy");
    const final = await loadJob(db, job.id);
    expect(final!.status).toBe("undone");
    expect(final!.lockedUntil).toBeNull();
    expect((final!.report as Record<string, any>).undo.removed).toEqual({ Patient: 2 });
    const again = await undoJob(job.id, { db, undo });
    expect(again.ok).toBe(false);
    const exportJob = await newJob({ status: "done" });
    const wrong = await undoJob(exportJob.id, { db, undo });
    expect(wrong.ok === false && wrong.reason).toBe("wrong_status");
  });
});
