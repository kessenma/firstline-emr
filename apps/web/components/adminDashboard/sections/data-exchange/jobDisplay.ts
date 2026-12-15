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
import { progressText, type Progress } from "./autoSendTiming";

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

/**
 * The run the Import panel shows: the pinned one; none when the admin asked for a new import;
 * else the newest import that still needs something (steppable or waiting for confirmation).
 */
export function pickCurrentImport<J extends Pick<JobView, "id" | "kind" | "status">>(
  jobs: readonly J[],
  pinnedId: string | null,
  showNew: boolean,
): J | null {
  if (pinnedId) return jobs.find((j) => j.id === pinnedId) ?? null;
  if (showNew) return null;
  return (
    jobs.find(
      (j) =>
        (j.kind === "import_file" || j.kind === "pull") &&
        (isSteppable(j) || j.status === "awaiting_confirmation"),
    ) ?? null
  );
}

function workingLabel(job: Pick<JobView, "kind" | "status">): string {
  if (job.status === "queued") return "Starting";
  if (job.status === "applying") return "Importing";
  if (job.kind === "export_all") return "Exporting";
  if (job.kind === "pull") return "Pulling from OpenEMR";
  if (job.kind === "send") return "Sending";
  return "Reading the file";
}

/**
 * A job's status words. `background`: the progress of the "send existing patients" run while the
 * background sender moves it (autoSendTiming → backgroundStartRun); it goes on without this page.
 */
export function describeJob(
  job: Pick<JobView, "kind" | "status" | "needsStep" | "error" | "handedOver">,
  step: StepState,
  background?: Progress | null,
): JobStatusView {
  if (job.kind === "api_export" && isSteppable(job)) {
    // The client's status polls move its export; this page never does, so it never pauses here.
    return { label: "Exporting", tone: "working", paused: false };
  }
  if (isSteppable(job)) {
    if (step.stoppedError) {
      return { label: "Stopped", tone: "bad", paused: true, detail: step.stoppedError };
    }
    if (background) {
      return { label: "Sending in the background", tone: "working", paused: false, detail: progressText(background) };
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
      // An unattended command-line run stopped on possible duplicates (CD16).
      if (job.handedOver) return { label: "Waiting for an admin", tone: "attention", paused: false };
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

/** "from the command line (backup host)" for runs a command-line key started (CD6). */
export function commandLineLabel(job: Pick<JobView, "commandLine">): string | null {
  if (!job.commandLine) return null;
  return job.commandLine.keyName ? `from the command line (${job.commandLine.keyName})` : "from the command line";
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
    case "api_export":
      return "FHIR API export";
    default:
      return kind;
  }
}

const API_EXPORT_LEVEL_LABELS: Record<NonNullable<JobView["apiExport"]>["level"], string> = {
  system: "System level",
  patient: "Patient level",
  group: "Mission level",
};

/**
 * An API client's export: "FHIR API export · District reporting server", the client's name alone
 * for the API clients panel's list, and "Mission level" (a removed client reads "a removed system").
 */
export function apiExportTitle(job: Pick<JobView, "apiExport">): { title: string; clientName: string; level: string } {
  const name = job.apiExport?.clientName?.trim() || "a removed system";
  return {
    title: `${kindLabel("api_export")} · ${name}`,
    clientName: name,
    level: API_EXPORT_LEVEL_LABELS[job.apiExport?.level ?? "system"],
  };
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
  // PDFs and images brought in as patient files (lib/fhir/import/files.ts → FILE_REPORT_TYPE).
  PatientFile: "Patient files",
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
  "Encounter",
  "Observation",
  "DocumentReference",
  "PatientFile",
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

/** One short line for the past runs list: preview words while open, outcome words once ended. */
export function runSummary(job: Pick<JobView, "kind" | "status" | "counts" | "report">): string {
  if (job.kind === "api_export") {
    // Lines per record type, then the `deleted` file's entries (a `_since` export).
    const { deleted, ...types } = job.counts ?? {};
    const parts = [countsLine(types)].filter(Boolean);
    if (typeof deleted === "number" && deleted > 0) parts.push(`${deleted.toLocaleString()} deleted`);
    return parts.join(" · ");
  }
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
  switch (job.status) {
    case "undone": {
      const undo = undoSummary(job.report);
      if (!undo) return "Undone";
      const removed = Object.values(undo.removed).reduce((n, v) => n + v, 0);
      const kept = undo.kept.reduce((n, r) => n + r.count, 0);
      return kept ? `Undone: ${removed} removed, ${kept} kept` : `Undone: ${removed} removed`;
    }
    case "cancelled":
      return "Cancelled before importing";
    case "failed":
      // The error is on the run itself; a preview's counts would read as if they were saved.
      return "";
    case "done":
      return importOutcome(job.report);
    default:
      break;
  }
  if (!job.report) return "";
  const t = reportTotals(job.report);
  const parts = [`${t.new} new`, `${t.matched} already here`];
  if (t.skipped) parts.push(`${t.skipped} skipped`);
  if (t.failed) parts.push(`${t.failed} failed`);
  return parts.join(", ");
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** What a finished import added: "42 patients and 310 records added, 3 skipped". */
export function importOutcome(report: JobReport | null | undefined): string {
  const rows = reportRows(report);
  let patients = 0;
  let records = 0;
  let skipped = 0;
  let failed = 0;
  for (const r of rows) {
    if (r.resourceType === "Patient") patients += r.new;
    else if (r.resourceType !== "Practitioner") records += r.new;
    skipped += r.skipped;
    failed += r.failed;
  }
  let head: string;
  if (patients && records) head = `${plural(patients, "patient", "patients")} and ${plural(records, "record", "records")} added`;
  else if (patients) head = `${plural(patients, "patient", "patients")} added`;
  else if (records) head = `${plural(records, "record", "records")} added`;
  else head = "Nothing new added";
  const parts = [head];
  if (skipped) parts.push(`${skipped.toLocaleString()} skipped`);
  if (failed) parts.push(`${failed.toLocaleString()} failed`);
  return parts.join(", ");
}

/** True when an import or pull added and merged nothing (then there's nothing to undo). */
export function importAddedNothing(report: JobReport | null | undefined): boolean {
  const added = reportRows(report).reduce((n, r) => n + r.new, 0);
  return added === 0 && !((report?.merged?.patients ?? 0) > 0);
}

/**
 * After an import with merged possible duplicates: "5 records added to an existing chart"
 * (or "to 2 existing charts"). Null when nothing was merged.
 */
export function mergedSummary(report: JobReport | null | undefined): string | null {
  const m = report?.merged;
  if (!m || !(m.patients > 0)) return null;
  const where = m.patients === 1 ? "an existing chart" : `${m.patients.toLocaleString()} existing charts`;
  return `${plural(m.records ?? 0, "record", "records")} added to ${where}`;
}

/** After undo of an import that added to existing charts: they stay. Null otherwise. */
export function mergedKeptNote(report: JobReport | null | undefined): string | null {
  const n = report?.merged?.patients ?? 0;
  if (!(n > 0)) return null;
  return n === 1
    ? "The chart you chose to add to was kept."
    : "The charts you chose to add to were kept.";
}

/**
 * The preview's mission line, from the run's mission id and the missions this page knows. A pull
 * says "new patients" (only the patients it creates get the mission; Q55).
 */
export function missionLine(
  missionId: string | null | undefined,
  missions: ReadonlyArray<{ id: string; name: string }>,
  kind: JobView["kind"] = "import_file",
): string {
  const head = kind === "pull" ? "Mission for new patients from OpenEMR" : "Mission for imported patients";
  if (!missionId) return `${head}: none`;
  const m = missions.find((x) => x.id === missionId);
  return m ? `${head}: ${m.name}` : `${head}: one that is no longer listed`;
}

// ── People ──

/**
 * Where an imported person came from: the organization named in the file; else "A FHIR file" for
 * uploads; else the other server's host.
 */
export function sourceLabel(sourceSystem: string, sourceName?: string | null): string {
  if (sourceName?.trim()) return sourceName.trim();
  if (sourceSystem === FILE_SOURCE_SYSTEM || sourceSystem.startsWith(`${FILE_SOURCE_SYSTEM}:`)) {
    return "A FHIR file";
  }
  try {
    return new URL(sourceSystem).host || sourceSystem;
  } catch {
    return sourceSystem;
  }
}

// ── Upload checks ──

export const IMPORT_EXTENSIONS = [".json", ".ndjson", ".gz", ".zip"] as const;

/** Content-free reason the file can't be sent, or null when it can. */
export function checkImportFile(file: { name: string; size: number }): string | null {
  const lower = file.name.toLowerCase();
  if (!IMPORT_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return "Choose a .json, .ndjson, .ndjson.gz or .zip file.";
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
/** From this many new patients the preview adds a stronger line (Q31). */
export const VERY_LARGE_IMPORT_PATIENTS = 5000;
export const VERY_LARGE_IMPORT_LINE = "This takes over a minute. Keep this page open.";

/**
 * The preview's warning for a big import or pull (shared by both): null below 1,000 new
 * patients; from 1,000 the phone download line; from 5,000 also the stronger line.
 */
export function largeImportWarning(
  newPatients: number,
): { line: string; strongLine: string | null } | null {
  if (!(newPatients >= LARGE_IMPORT_PATIENTS)) return null;
  return {
    line: `${newPatients.toLocaleString("en-US")} new patients. Every phone that signs in downloads them, which can take a while on a slow connection.`,
    strongLine: newPatients >= VERY_LARGE_IMPORT_PATIENTS ? VERY_LARGE_IMPORT_LINE : null,
  };
}
