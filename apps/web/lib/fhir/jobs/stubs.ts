// lib/fhir/jobs/stubs.ts
// TEMPORARY stand-ins for the step functions P2-A and P2-B are building, with the names and
// signatures in api.ts, so the runner and routes can be exercised before those branches merge.
// Removed when `stepModules.ts` points at the real modules.

import { asc, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { patients } from "@/db/schema";
import type { JobCounts, ReportReason, StepFunction } from "./types";

const PAGE = 3;
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Walks the patients table a few rows per step (no file is written). */
export const exportAllStep: StepFunction = async (job, ctx) => {
  const after = (job.cursor?.afterId as string | undefined) ?? null;
  const counts: JobCounts = { ...(job.counts ?? {}) };
  const started = Date.now();
  let last = after;
  let done = false;
  while (Date.now() - started < ctx.budgetMs) {
    const rows = await db
      .select({ id: patients.id })
      .from(patients)
      .where(last ? gt(patients.id, last) : sql`true`)
      .orderBy(asc(patients.id))
      .limit(PAGE);
    if (rows.length === 0) {
      done = true;
      break;
    }
    counts.Patient = (counts.Patient ?? 0) + rows.length;
    last = rows[rows.length - 1].id;
    await delay(500);
    break;
  }
  return { cursor: last ? { afterId: last } : null, done, counts };
};

export const importPlanStep: StepFunction = async () => ({
  cursor: null,
  done: true,
  counts: {},
  nextStatus: "awaiting_confirmation",
  report: { byType: {} },
});

export const importApplyStep: StepFunction = async (job) => ({
  cursor: job.cursor,
  done: true,
  counts: job.counts ?? {},
});

export async function undoImport(
  _jobId: string,
): Promise<{ removed: JobCounts; kept: ReportReason[] }> {
  return { removed: {}, kept: [] };
}
