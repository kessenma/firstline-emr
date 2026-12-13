// lib/fhir/send/report.ts
// The send job's report and counts (JobReport.send, byType), built from the per-patient reports.
// Pure. Reasons are content-free by construction (plan.ts / execute.ts).

import type {
  JobCounts,
  JobReport,
  ResourceTypeReport,
  SendItemOutcome,
  SendItemReport,
  SendPatientReport,
} from "../jobs/types";
import { emptyTypeReport } from "../jobs/types";

const OUTCOMES: readonly SendItemOutcome[] = [
  "created",
  "updated",
  "unchanged",
  "changed_there",
  "refused",
  "not_sent",
  "failed",
];

/**
 * A patient continued in a later step (budget or pause): what the earlier part did stays unless
 * the later part learnt more. An item reported "created" or "updated" before and "unchanged" now
 * keeps the earlier outcome (it was written by this job).
 */
export function mergePatientReport(before: SendPatientReport, after: SendPatientReport): SendPatientReport {
  const key = (i: SendItemReport) => `${i.kind}|${i.localId}`;
  const earlier = new Map(before.items.map((i) => [key(i), i]));
  const items: SendItemReport[] = [];
  const seen = new Set<string>();
  for (const item of after.items) {
    const old = earlier.get(key(item));
    seen.add(key(item));
    items.push(
      old && item.outcome === "unchanged" && (old.outcome === "created" || old.outcome === "updated") ? old : item,
    );
  }
  for (const item of before.items) if (!seen.has(key(item))) items.push(item);
  return { ...after, externalId: after.externalId ?? before.externalId, items };
}

/** Put a patient's report into the list (replacing / merging its earlier entry). */
export function upsertPatient(list: SendPatientReport[], entry: SendPatientReport, merge: boolean): SendPatientReport[] {
  const i = list.findIndex((p) => p.patientId === entry.patientId);
  if (i < 0) return [...list, entry];
  const next = list.slice();
  next[i] = merge ? mergePatientReport(list[i], entry) : entry;
  return next;
}

/** Item outcome totals of one patient, for its log row. */
export function outcomeCounts(items: readonly SendItemReport[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const o of OUTCOMES) counts[o] = 0;
  for (const i of items) counts[i.outcome] = (counts[i.outcome] ?? 0) + 1;
  return counts;
}

/** Job counts: patients done / total / not ready, and item outcome totals. */
export function sendCounts(patients: readonly SendPatientReport[], done: number, total: number): JobCounts {
  const counts: JobCounts = { patients: total, patientsDone: done, notReady: 0 };
  for (const o of OUTCOMES) counts[o] = 0;
  for (const p of patients) {
    if (!p.ready) counts.notReady++;
    for (const i of p.items) counts[i.outcome]++;
  }
  return counts;
}

function bump(list: ResourceTypeReport["skipped"], code: string, message: string): void {
  const row = list.find((r) => r.code === code && r.message === message);
  if (row) row.count++;
  else list.push({ code, message, count: 1 });
}

/** byType per item kind (patient, problem, allergy, …): new / matched / skipped / failed. */
export function byKind(patients: readonly SendPatientReport[]): Record<string, ResourceTypeReport> {
  const out: Record<string, ResourceTypeReport> = {};
  for (const p of patients) {
    for (const i of p.items) {
      const r = (out[i.kind] ??= emptyTypeReport());
      switch (i.outcome) {
        case "created":
          r.new++;
          break;
        case "updated":
        case "unchanged":
          r.matched++;
          break;
        case "changed_there":
        case "not_sent":
          bump(r.skipped, i.outcome, i.reason ?? i.outcome);
          break;
        case "refused":
        case "failed":
          bump(r.failed, i.outcome, i.reason ?? i.outcome);
          break;
      }
    }
  }
  return out;
}

export function buildReport(patients: SendPatientReport[], notes: string[]): JobReport {
  return { byType: byKind(patients), send: patients, ...(notes.length ? { notes } : {}) };
}
