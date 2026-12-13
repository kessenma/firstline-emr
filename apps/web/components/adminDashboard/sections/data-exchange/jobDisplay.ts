// apps/web/components/adminDashboard/sections/data-exchange/jobDisplay.ts
// Pure helpers for the Data exchange section: status words, report rows, file checks.
// No React, no fetch, so they can be unit tested.

import { IMPORT_LIMITS, type JobView } from "@/lib/fhir/jobs/api";
import { FILE_SOURCE_SYSTEM } from "@/lib/fhir/import/ids";
import {
  STEPPABLE_STATUSES,
  type JobCounts,
  type JobReport,
  type ReportReason,
  type ResourceTypeReport,
} from "@/lib/fhir/jobs/types";
import { sendRunSummary } from "./connectionDisplay";

// ── Status ──

export type JobTone = "working" | "attention" | "good" | "bad" | "muted";

export interface JobStatusView {
  label: string;
  tone: JobTone;
  /** A steppable job nobody is moving forward right now. */
  paused: boolean;
  /** Extra line under the label (an error, or how to continue). */
  detail?: string;
}

/** What this page knows about its own stepping of a job. */
export interface StepState {
  /** The page is open and visible, so it keeps calling /step. */
  live: boolean;
  /** The last /step call failed and the page stopped stepping this job. */
  stoppedError?: string | null;
}

export function isSteppable(job: Pick<JobView, "status">): boolean {
  return STEPPABLE_STATUSES.includes(job.status);
}

function workingLabel(job: Pick<JobView, "kind" | "status">): string {
  if (job.status === "queued") return "Starting";
  if (job.status === "applying") return "Importing";
  if (job.kind === "export_all") return "Exporting";
  if (job.kind === "pull") return "Pulling from OpenEMR";
  if (job.kind === "send") return "Sending";
  return "Reading the file";
}

export function describeJob(
  job: Pick<JobView, "kind" | "status" | "needsStep" | "error">,
  step: StepState,
): JobStatusView {
  if (isSteppable(job)) {
    if (step.stoppedError) {
      return { label: "Stopped", tone: "bad", paused: true, detail: step.stoppedError };
    }
    if (!job.needsStep) {
      // Another window holds the job; the server says not to step it from here.
      return { label: `${workingLabel(job)} in another window`, tone: "working", paused: false };
    }
    if (step.live) {
      return { label: workingLabel(job), tone: "working", paused: false };
    }
    return {
      label: "Paused",
      tone: "attention",
      paused: true,
      detail: "Open this page to continue.",
    };
  }
  switch (job.status) {
    case "awaiting_confirmation":
      return { label: "Ready to review", tone: "attention", paused: false };
    case "done":
      return { label: "Done", tone: "good", paused: false };
    case "failed":
      return { label: "Failed", tone: "bad", paused: false, detail: job.error ?? undefined };
    case "cancelled":
      return { label: "Cancelled", tone: "muted", paused: false };
    case "undone":
      return { label: "Undone", tone: "muted", paused: false };
    default:
      return { label: job.status, tone: "muted", paused: false };
  }
}

export function kindLabel(kind: JobView["kind"]): string {
  switch (kind) {
    case "export_all":
      return "Export all";
    case "import_file":
      return "Import";
    case "pull":
      return "Pull";
    case "send":
      return "Send";
    default:
      return kind;
  }
}

// ── Resource types ──

const TYPE_LABELS: Record<string, string> = {
  Patient: "Patients",
  Condition: "Problems",
  Procedure: "Surgeries",
  FamilyMemberHistory: "Family history",
  AllergyIntolerance: "Allergies",
  MedicationStatement: "Medicines",
  MedicationRequest: "Medicine orders",
  Observation: "Observations",
  DocumentReference: "Notes",
  CareTeam: "Care teams",
  Practitioner: "Staff",
  PractitionerRole: "Staff roles",
  Organization: "Organizations",
  Location: "Locations",
  Encounter: "Visits",
  Immunization: "Immunizations",
  Provenance: "Provenance",
};

/** Order rows the way a reader thinks about a chart: patients first, then their lists. */
const TYPE_ORDER = [
  "Patient",
  "Condition",
  "Procedure",
  "FamilyMemberHistory",
  "AllergyIntolerance",
  "MedicationStatement",
  "MedicationRequest",
  "Observation",
  "DocumentReference",
  "CareTeam",
  "Practitioner",
  "PractitionerRole",
  "Organization",
  "Location",
];

export function typeLabel(resourceType: string): string {
  return TYPE_LABELS[resourceType] ?? resourceType;
}

export function compareTypes(a: string, b: string): number {
  const ia = TYPE_ORDER.indexOf(a);
  const ib = TYPE_ORDER.indexOf(b);
  if (ia !== -1 || ib !== -1) {
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  }
  return a.localeCompare(b);
}

// ── Report ──

export interface ReportRow {
  resourceType: string;
  label: string;
  new: number;
  matched: number;
  possibleDuplicate: number;
  changedHereKept: number;
  skipped: number;
  failed: number;
  skippedReasons: ReportReason[];
  failedReasons: ReportReason[];
}

const sumReasons = (reasons: ReportReason[] | undefined) =>
  (reasons ?? []).reduce((n, r) => n + (Number.isFinite(r.count) ? r.count : 0), 0);

export function reportRows(report: JobReport | null | undefined): ReportRow[] {
  if (!report?.byType) return [];
  return Object.entries(report.byType)
    .sort(([a], [b]) => compareTypes(a, b))
    .map(([resourceType, r]: [string, ResourceTypeReport]) => ({
      resourceType,
      label: typeLabel(resourceType),
      new: r.new ?? 0,
      matched: r.matched ?? 0,
      possibleDuplicate: r.possibleDuplicate ?? 0,
      changedHereKept: r.changedHereKept ?? 0,
      skipped: sumReasons(r.skipped),
      failed: sumReasons(r.failed),
      skippedReasons: r.skipped ?? [],
      failedReasons: r.failed ?? [],
    }));
}

export interface ReportTotals {
  new: number;
  matched: number;
  possibleDuplicate: number;
  changedHereKept: number;
  skipped: number;
  failed: number;
  notTaken: number;
}

export function reportTotals(report: JobReport | null | undefined): ReportTotals {
  const rows = reportRows(report);
  const t: ReportTotals = {
    new: 0,
    matched: 0,
    possibleDuplicate: 0,
    changedHereKept: 0,
    skipped: 0,
    failed: 0,
    notTaken: 0,
  };
  for (const r of rows) {
    t.new += r.new;
    t.matched += r.matched;
    t.possibleDuplicate += r.possibleDuplicate;
    t.changedHereKept += r.changedHereKept;
    t.skipped += r.skipped;
    t.failed += r.failed;
  }
  for (const n of Object.values(report?.notTaken ?? {})) t.notTaken += n;
  return t;
}

/** Record types in the file Firstline doesn't take, sorted by count. */
export function notTakenRows(report: JobReport | null | undefined): Array<{ resourceType: string; label: string; count: number }> {
  return Object.entries(report?.notTaken ?? {})
    .filter(([, count]) => count > 0)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([resourceType, count]) => ({ resourceType, label: typeLabel(resourceType), count }));
}

/** What undo did, when the runner stored it on the report (lib/fhir/jobs/api.ts → undo). */
export interface UndoSummary {
  removed: JobCounts;
  kept: ReportReason[];
}

export function undoSummary(report: JobReport | null | undefined): UndoSummary | null {
  const undo = (report as (JobReport & { undo?: Partial<UndoSummary> }) | null | undefined)?.undo;
  if (!undo) return null;
  return { removed: undo.removed ?? {}, kept: undo.kept ?? [] };
}

/** Counts as "Patients 12 · Problems 40", in chart order, zeros left out. */
export function countsLine(counts: JobCounts | null | undefined): string {
  return Object.entries(counts ?? {})
    .filter(([, n]) => typeof n === "number" && n > 0)
    .sort(([a], [b]) => compareTypes(a, b))
    .map(([type, n]) => `${typeLabel(type)} ${n.toLocaleString()}`)
    .join(" · ");
}

/** One short line for the past runs list. */
export function runSummary(job: Pick<JobView, "kind" | "status" | "counts" | "report">): string {
  if (job.kind === "export_all") {
    const files = job.report?.files ?? [];
    const lines = files.length
      ? files.reduce((n, f) => n + f.lines, 0)
      : Object.values(job.counts ?? {}).reduce((n, v) => n + (typeof v === "number" ? v : 0), 0);
    if (!lines) return "";
    if (files.length) return `${lines.toLocaleString()} records in ${files.length} ${files.length === 1 ? "file" : "files"}`;
    return isSteppable(job) ? `${lines.toLocaleString()} records so far` : `${lines.toLocaleString()} records`;
  }
  if (job.kind === "send") return sendRunSummary(job);
  const undo = undoSummary(job.report);
  if (job.status === "undone" && undo) {
    const removed = Object.values(undo.removed).reduce((n, v) => n + v, 0);
    const kept = undo.kept.reduce((n, r) => n + r.count, 0);
    return kept ? `${removed} removed, ${kept} kept` : `${removed} removed`;
  }
  if (!job.report) return "";
  const t = reportTotals(job.report);
  const parts = [`${t.new} new`, `${t.matched} already here`];
  if (t.skipped) parts.push(`${t.skipped} skipped`);
  if (t.failed) parts.push(`${t.failed} failed`);
  return parts.join(", ");
}

// ── People ──

/** Where an imported person came from: the other server's host, or "A file" for uploads. */
export function sourceLabel(sourceSystem: string): string {
  if (sourceSystem === FILE_SOURCE_SYSTEM) return "A file";
  try {
    return new URL(sourceSystem).host || sourceSystem;
  } catch {
    return sourceSystem;
  }
}

// ── Upload checks ──

export const IMPORT_EXTENSIONS = [".json", ".ndjson", ".zip"] as const;

/** Content-free reason the file can't be sent, or null when it can. */
export function checkImportFile(file: { name: string; size: number }): string | null {
  const lower = file.name.toLowerCase();
  if (!IMPORT_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return "Choose a .json, .ndjson or .zip file.";
  }
  if (file.size === 0) return "The file is empty.";
  if (file.size > IMPORT_LIMITS.maxFileBytes) {
    return `The file is larger than ${formatBytes(IMPORT_LIMITS.maxFileBytes)}.`;
  }
  return null;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return "";
  const one = (n: number) => n.toFixed(1).replace(/\.0$/, "");
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${one(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${one(bytes / (1024 * 1024))} MB`;
  return `${one(bytes / (1024 * 1024 * 1024))} GB`;
}

/** Above this many new patients the preview says every phone will download them. */
export const LARGE_IMPORT_PATIENTS = 1000;
