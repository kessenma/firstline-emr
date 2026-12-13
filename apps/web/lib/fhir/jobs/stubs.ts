// lib/fhir/jobs/stubs.ts
// TEMPORARY stand-ins for the import step functions P2-B is building, with the names and
// signatures in api.ts, so the runner and routes can be exercised before that branch merges.
// Removed when `stepModules.ts` points at lib/fhir/import/steps.ts.

import type { JobCounts, ReportReason, StepFunction } from "./types";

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
