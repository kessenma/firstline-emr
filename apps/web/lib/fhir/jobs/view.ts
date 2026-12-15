// lib/fhir/jobs/view.ts
// fhir_jobs row → the JobView the admin API returns (api.ts). Pure.

import type { FhirJob } from "@/db/schema/dataExchange";
import type { ApiExportView, JobView } from "./api";
import type { JobReport } from "./types";
import { STEPPABLE_STATUSES } from "./types";

export function toJobView(
  job: FhirJob,
  createdByName: string | null,
  now: Date,
  apiClientName: string | null = null,
): JobView {
  if (job.kind === "api_export") return apiExportView(job, apiClientName);
  const lockedByOther = !!job.lockedUntil && job.lockedUntil.getTime() > now.getTime();
  return {
    id: job.id,
    kind: job.kind,
    status: job.status,
    counts: job.counts ?? {},
    report: (job.report as JobReport | null) ?? null,
    fileName: job.fileName,
    fileSize: job.fileSize,
    error: job.error,
    steps: job.steps,
    createdById: job.createdById,
    createdByName,
    createdAt: job.createdAt.toISOString(),
    startedAt: job.startedAt?.toISOString() ?? null,
    finishedAt: job.finishedAt?.toISOString() ?? null,
    needsStep: STEPPABLE_STATUSES.includes(job.status) && !lockedByOther,
    ...(job.kind === "import_file" || job.kind === "pull" ? { missionId: jobMissionId(job) } : {}),
    ...(job.adminNoticeAt && job.status === "awaiting_confirmation" ? { handedOver: true } : {}),
  };
}

const API_EXPORT_LEVELS = ["system", "patient", "group"] as const;

/**
 * An API client's bulk export as Past runs shows it (P7-PAST-RUNS): client, level, status, counts
 * (lines per record type, `deleted` entries), start and finish. No report (it lists the client's
 * file keys), no file name, never `needsStep`: the client's status polls move it, not this page.
 */
function apiExportView(job: FhirJob, clientName: string | null): JobView {
  const raw = (job.options as Record<string, unknown> | null)?.level;
  const level = (API_EXPORT_LEVELS as readonly unknown[]).includes(raw) ? (raw as ApiExportView["level"]) : "system";
  return {
    id: job.id,
    kind: job.kind,
    status: job.status,
    counts: numericCounts(job.counts),
    report: null,
    fileName: null,
    fileSize: null,
    error: job.error,
    steps: job.steps,
    createdById: null,
    createdByName: null,
    createdAt: job.createdAt.toISOString(),
    startedAt: job.startedAt?.toISOString() ?? null,
    finishedAt: job.finishedAt?.toISOString() ?? null,
    needsStep: false,
    apiExport: { clientName, level },
  };
}

/** Seconds until another caller's lock runs out (for a Retry-After header), or null. */
export function lockSecondsLeft(job: Pick<FhirJob, "lockedUntil">, now: Date): number | null {
  if (!job.lockedUntil) return null;
  const ms = job.lockedUntil.getTime() - now.getTime();
  return ms > 0 ? Math.ceil(ms / 1000) : null;
}

/** Only numeric entries, so a log row can never carry text. */
export function numericCounts(counts: Record<string, unknown> | null | undefined) {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(counts ?? {})) {
    if (typeof v === "number" && Number.isFinite(v)) out[k.slice(0, 64)] = v;
  }
  return out;
}

/** Totals for the summary notification and the log, from the report (counts as fallback). */
export function importTotals(job: Pick<FhirJob, "report" | "counts">): {
  patients: number;
  records: number;
  skipped: number;
  failed: number;
} {
  const report = job.report as JobReport | null;
  const byType = report?.byType ?? {};
  let patients = 0;
  let records = 0;
  let skipped = 0;
  let failed = 0;
  for (const [type, r] of Object.entries(byType)) {
    if (type === "Patient") patients += r.new ?? 0;
    else if (type !== "Practitioner") records += r.new ?? 0;
    skipped += (r.skipped ?? []).reduce((n, s) => n + (s.count ?? 0), 0);
    failed += (r.failed ?? []).reduce((n, s) => n + (s.count ?? 0), 0);
  }
  if (!report && job.counts) {
    patients = job.counts.Patient ?? job.counts.patients ?? 0;
    failed = job.counts.failed ?? 0;
  }
  return { patients, records, skipped, failed };
}

export function importSummaryMessage(job: Pick<FhirJob, "report" | "counts">): string {
  const t = importTotals(job);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const parts = [
    `${plural(t.patients, "new patient", "new patients")} and ${plural(t.records, "record", "records")} added`,
  ];
  if (t.skipped > 0) parts.push(`${t.skipped} skipped`);
  if (t.failed > 0) parts.push(`${t.failed} failed`);
  return `FHIR import finished: ${parts.join(", ")}. The report is in Admin dashboard → System Tools → Data Exchange.`;
}

/**
 * Admins are told about an import that changed something. A re-import that added nothing sends
 * no notification; the admin who ran it sees the report on the page.
 */
export function shouldNotifyImportFinished(job: Pick<FhirJob, "report" | "counts">): boolean {
  const t = importTotals(job);
  return t.patients > 0 || t.records > 0;
}

/** The mission an import's or a pull's new patients go to (`options.missionId`), or null. */
export function jobMissionId(job: Pick<FhirJob, "options">): string | null {
  const raw = (job.options as Record<string, unknown> | null)?.missionId;
  return typeof raw === "string" && raw ? raw : null;
}

/**
 * Organization names imports recorded (`report.source`), by job id and by source system, so
 * People from OpenEMR can say where a person came from.
 */
export function sourceNamesFromJobs(jobs: Array<{ id: string; report: unknown }>): {
  byJob: Map<string, string>;
  bySystem: Map<string, string>;
} {
  const byJob = new Map<string, string>();
  const bySystem = new Map<string, string>();
  for (const j of jobs) {
    const source = (j.report as JobReport | null)?.source;
    const name = typeof source?.name === "string" ? source.name.trim() : "";
    if (!name) continue;
    byJob.set(j.id, name);
    if (typeof source?.system === "string" && !bySystem.has(source.system))
      bySystem.set(source.system, name);
  }
  return { byJob, bySystem };
}
