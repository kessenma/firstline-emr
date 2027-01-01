// apps/mobile/src/utils/admin/dataExchange.ts
//
// Admin → Data Exchange on the phone (admin parity M6f): the shapes the web's data exchange
// routes answer (apps/web/lib/fhir/jobs/api.ts, types.ts, remote/api.ts; the phone can't import
// apps/web) and the words the web section shows for them (jobDisplay.ts, connectionDisplay.ts,
// parts.tsx). dataExchange.sameAsWeb.test.ts holds the statuses, limits and sentences equal to
// the web's files. Pure: no React Native imports, no requests.
//
// A run moves only while something keeps calling POST /jobs/{id}/step. On the web that is the
// open page; on the phone it is the open section while the app is in front (nextJobToStep).

// ── Shapes (lib/fhir/jobs/types.ts, api.ts) ──

export const FHIR_JOB_KINDS = ['export_all', 'import_file', 'pull', 'send', 'api_export'] as const;
export type FhirJobKind = (typeof FHIR_JOB_KINDS)[number];

export const FHIR_JOB_STATUSES = [
  'queued',
  'running',
  'awaiting_confirmation',
  'applying',
  'done',
  'failed',
  'cancelled',
  'undone',
] as const;
export type FhirJobStatus = (typeof FHIR_JOB_STATUSES)[number];

/** Statuses a step may still move forward. */
export const STEPPABLE_STATUSES: readonly FhirJobStatus[] = ['queued', 'running', 'applying'];

export type JobCounts = Record<string, number>;

export interface ReportReason {
  code: string;
  message: string;
  count: number;
}

export interface ResourceTypeReport {
  new: number;
  matched: number;
  possibleDuplicate: number;
  changedHereKept: number;
  skipped: ReportReason[];
  failed: ReportReason[];
}

export interface PossibleDuplicate {
  incomingKey: string;
  existingPatientId: string;
  decision?: 'merge' | 'new';
  /** "Patient 3 in the file: O. K., born 1990" (initials and birth year only). */
  incomingLabel?: string;
  /** "record no. 000007". */
  existingLabel?: string;
}

export interface SendItemReport {
  kind: string;
  localId: string;
  outcome: 'created' | 'updated' | 'unchanged' | 'changed_there' | 'refused' | 'not_sent' | 'failed';
  reason?: string;
}

export interface SendPatientReport {
  patientId: string;
  ready: boolean;
  reasons: string[];
  externalId: string | null;
  items: SendItemReport[];
}

export interface JobReport {
  byType: Record<string, ResourceTypeReport>;
  possibleDuplicates?: PossibleDuplicate[];
  source?: { system: string; name: string | null };
  merged?: { patients: number; records: number };
  notTaken?: Record<string, number>;
  notes?: string[];
  files?: Array<{ resourceType: string; key: string; lines: number }>;
  undo?: { removed: JobCounts; kept: ReportReason[]; at: string };
  send?: SendPatientReport[];
}

export interface JobView {
  id: string;
  kind: FhirJobKind;
  status: FhirJobStatus;
  counts: JobCounts;
  report: JobReport | null;
  fileName: string | null;
  fileSize: number | null;
  error: string | null;
  steps: number;
  createdById: string | null;
  createdByName: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** True when the client should call /step again (steppable and not held by another caller). */
  needsStep: boolean;
  missionId?: string | null;
  apiExport?: { clientName: string | null; level: 'system' | 'patient' | 'group' };
  commandLine?: { keyName: string | null };
  handedOver?: boolean;
}

export interface PractitionerView {
  id: string;
  sourceSystem: string;
  sourceName?: string | null;
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
  recordCount: number;
  linkedUserId: string | null;
  createdAt: string;
}

/** The part of GET /api/admin/data-exchange/connection the phone shows (lib/fhir/remote/api.ts). */
export interface ConnectionView {
  baseUrl: string;
  serverSoftware: string | null;
  serverVersion: string | null;
  pull: { clientId: string | null; lastPullAt: string | null };
  send: { clientId: string | null; signedIn: boolean; signedInAs: string | null; lastSendAt: string | null };
  lastOkAt: string | null;
  lastError: string | null;
}

export interface ConnectionResponse {
  connection: ConnectionView | null;
  configured: boolean;
}

/** Upload limits the route enforces (IMPORT_LIMITS in lib/fhir/jobs/api.ts). */
export const IMPORT_LIMITS = {
  maxFileBytes: 200 * 1024 * 1024,
} as const;

/** Uploaded and exported files are deleted after this many days (UPLOAD_RETENTION_DAYS). */
export const UPLOAD_RETENTION_DAYS = 7;

// ── Status ──

export type JobTone = 'working' | 'attention' | 'good' | 'bad' | 'muted';

export interface JobStatusView {
  label: string;
  tone: JobTone;
  /** A steppable run nobody is moving forward right now. */
  paused: boolean;
  detail?: string;
}

/** What this phone knows about its own stepping of a run. */
export interface StepState {
  /** The section is open and the app is in front, so the phone keeps calling /step. */
  live: boolean;
  /** The last /step call failed and the phone stopped stepping this run. */
  stoppedError?: string | null;
}

export function isSteppable(job: Pick<JobView, 'status'>): boolean {
  return STEPPABLE_STATUSES.includes(job.status);
}

function workingLabel(job: Pick<JobView, 'kind' | 'status'>): string {
  if (job.status === 'queued') return 'Starting';
  if (job.status === 'applying') return 'Importing';
  if (job.kind === 'export_all') return 'Exporting';
  if (job.kind === 'pull') return 'Pulling from OpenEMR';
  if (job.kind === 'send') return 'Sending';
  return 'Reading the file';
}

/** Said under a paused run: the phone moves it only while this section is open. */
export const PAUSED_DETAIL = 'Open this section to continue.';

/** A run's status words (the web's describeJob, with "section" for "page"). */
export function describeJob(
  job: Pick<JobView, 'kind' | 'status' | 'needsStep' | 'error' | 'handedOver'>,
  step: StepState,
): JobStatusView {
  if (job.kind === 'api_export' && isSteppable(job)) {
    return { label: 'Exporting', tone: 'working', paused: false };
  }
  if (isSteppable(job)) {
    if (step.stoppedError) return { label: 'Stopped', tone: 'bad', paused: true, detail: step.stoppedError };
    if (!job.needsStep) return { label: `${workingLabel(job)} in another window`, tone: 'working', paused: false };
    if (step.live) return { label: workingLabel(job), tone: 'working', paused: false };
    return { label: 'Paused', tone: 'attention', paused: true, detail: PAUSED_DETAIL };
  }
  switch (job.status) {
    case 'awaiting_confirmation':
      if (job.handedOver) return { label: 'Waiting for an admin', tone: 'attention', paused: false };
      return { label: 'Ready to review', tone: 'attention', paused: false };
    case 'done':
      return { label: 'Done', tone: 'good', paused: false };
    case 'failed':
      return { label: 'Failed', tone: 'bad', paused: false, detail: job.error ?? undefined };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'muted', paused: false };
    case 'undone':
      return { label: 'Undone', tone: 'muted', paused: false };
    default:
      return { label: job.status, tone: 'muted', paused: false };
  }
}

/**
 * The run the phone steps next: the first that asks for a step, can be stepped, and was not
 * stopped by a failed step. None while the section is closed or the app is in the background.
 */
export function nextJobToStep(
  jobs: readonly JobView[],
  stopped: Readonly<Record<string, string>>,
  live: boolean,
): JobView | null {
  if (!live) return null;
  return jobs.find(j => j.needsStep && isSteppable(j) && j.kind !== 'api_export' && !stopped[j.id]) ?? null;
}

/** True when a run is moving that this phone is not moving (another window): poll the list. */
export function shouldPoll(jobs: readonly JobView[]): boolean {
  return jobs.some(j => isSteppable(j) && !j.needsStep);
}

/** The line at the top of the section while this phone moves a run. */
export const KEEP_OPEN_LINE =
  'Keep this section open and the app in front while a run is working: the phone moves it forward, and leaving pauses it.';

export function commandLineLabel(job: Pick<JobView, 'commandLine'>): string | null {
  if (!job.commandLine) return null;
  return job.commandLine.keyName ? `from the command line (${job.commandLine.keyName})` : 'from the command line';
}

export function kindLabel(kind: FhirJobKind): string {
  switch (kind) {
    case 'export_all':
      return 'Export all';
    case 'import_file':
      return 'Import';
    case 'pull':
      return 'Pull';
    case 'send':
      return 'Send';
    case 'api_export':
      return 'FHIR API export';
    default:
      return kind;
  }
}

/** The run the Import part shows (the web's pickCurrentImport). */
export function pickCurrentImport(
  jobs: readonly JobView[],
  pinnedId: string | null,
  showNew: boolean,
): JobView | null {
  if (pinnedId) return jobs.find(j => j.id === pinnedId) ?? null;
  if (showNew) return null;
  return (
    jobs.find(
      j => (j.kind === 'import_file' || j.kind === 'pull') && (isSteppable(j) || j.status === 'awaiting_confirmation'),
    ) ?? null
  );
}

// ── Record types ──

const TYPE_LABELS: Record<string, string> = {
  Patient: 'Patients',
  Condition: 'Problems',
  Procedure: 'Surgeries',
  FamilyMemberHistory: 'Family history',
  AllergyIntolerance: 'Allergies',
  MedicationStatement: 'Medicines',
  MedicationRequest: 'Medicine orders',
  Observation: 'Observations',
  DocumentReference: 'Notes',
  PatientFile: 'Patient files',
  CareTeam: 'Care teams',
  Practitioner: 'Staff',
  PractitionerRole: 'Staff roles',
  Organization: 'Organizations',
  Location: 'Locations',
  Encounter: 'Visits',
  Immunization: 'Immunizations',
  Provenance: 'Provenance',
};

const TYPE_ORDER = [
  'Patient',
  'Condition',
  'Procedure',
  'FamilyMemberHistory',
  'AllergyIntolerance',
  'MedicationStatement',
  'MedicationRequest',
  'Encounter',
  'Observation',
  'DocumentReference',
  'PatientFile',
  'CareTeam',
  'Practitioner',
  'PractitionerRole',
  'Organization',
  'Location',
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
    .map(([resourceType, r]) => ({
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
}

export function reportTotals(report: JobReport | null | undefined): ReportTotals {
  const t: ReportTotals = { new: 0, matched: 0, possibleDuplicate: 0, changedHereKept: 0, skipped: 0, failed: 0 };
  for (const r of reportRows(report)) {
    t.new += r.new;
    t.matched += r.matched;
    t.possibleDuplicate += r.possibleDuplicate;
    t.changedHereKept += r.changedHereKept;
    t.skipped += r.skipped;
    t.failed += r.failed;
  }
  return t;
}

/** One record type as a card's lines (D13: the web's table row, as label and value pairs). */
export function reportRowCells(row: ReportRow, mode: 'preview' | 'result'): Array<{ label: string; value: number }> {
  return [
    { label: mode === 'preview' ? 'New' : 'Added', value: row.new },
    { label: 'Already here', value: row.matched },
    { label: 'Possible duplicate', value: row.possibleDuplicate },
    { label: 'Changed here, kept', value: row.changedHereKept },
    { label: 'Skipped', value: row.skipped },
    { label: 'Failed', value: row.failed },
  ];
}

/** "Skipped · Problems: no start date (3)", for every skipped or failed reason. */
export function reasonLines(report: JobReport | null | undefined): string[] {
  return reportRows(report).flatMap(r => [
    ...r.skippedReasons.map(x => `Skipped · ${r.label}: ${x.message} (${x.count})`),
    ...r.failedReasons.map(x => `Failed · ${r.label}: ${x.message} (${x.count})`),
  ]);
}

/** Record types in the file Firstline doesn't take, as "Immunizations 4 · Provenance 2". */
export function notTakenLine(report: JobReport | null | undefined): string {
  return Object.entries(report?.notTaken ?? {})
    .filter(([, count]) => count > 0)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([type, count]) => `${typeLabel(type)} ${count}`)
    .join(' · ');
}

/** What a report says when it has no rows: a pull that found nothing new says so in its first note. */
export function emptyReportLine(report: JobReport | null | undefined): string {
  return report?.notes?.[0] ?? 'The file had no records Firstline reads.';
}

export interface UndoSummary {
  removed: JobCounts;
  kept: ReportReason[];
}

export function undoSummary(report: JobReport | null | undefined): UndoSummary | null {
  const undo = report?.undo;
  if (!undo) return null;
  return { removed: undo.removed ?? {}, kept: undo.kept ?? [] };
}

const n = (x: number) => x.toLocaleString('en-US');
const plural = (x: number, one: string, many: string) => `${n(x)} ${x === 1 ? one : many}`;

/** Counts as "Patients 12 · Problems 40", in chart order, zeros left out. */
export function countsLine(counts: JobCounts | null | undefined): string {
  return Object.entries(counts ?? {})
    .filter(([, v]) => typeof v === 'number' && v > 0)
    .sort(([a], [b]) => compareTypes(a, b))
    .map(([type, v]) => `${typeLabel(type)} ${n(v)}`)
    .join(' · ');
}

/** What a finished import added: "42 patients and 310 records added, 3 skipped". */
export function importOutcome(report: JobReport | null | undefined): string {
  let patients = 0;
  let records = 0;
  let skipped = 0;
  let failed = 0;
  for (const r of reportRows(report)) {
    if (r.resourceType === 'Patient') patients += r.new;
    else if (r.resourceType !== 'Practitioner') records += r.new;
    skipped += r.skipped;
    failed += r.failed;
  }
  let head: string;
  if (patients && records) head = `${plural(patients, 'patient', 'patients')} and ${plural(records, 'record', 'records')} added`;
  else if (patients) head = `${plural(patients, 'patient', 'patients')} added`;
  else if (records) head = `${plural(records, 'record', 'records')} added`;
  else head = 'Nothing new added';
  const parts = [head];
  if (skipped) parts.push(`${n(skipped)} skipped`);
  if (failed) parts.push(`${n(failed)} failed`);
  return parts.join(', ');
}

/** True when an import or pull added and merged nothing (then there's nothing to undo). */
export function importAddedNothing(report: JobReport | null | undefined): boolean {
  const added = reportRows(report).reduce((sum, r) => sum + r.new, 0);
  return added === 0 && !((report?.merged?.patients ?? 0) > 0);
}

/** "5 records added to an existing chart"; null when nothing was merged. */
export function mergedSummary(report: JobReport | null | undefined): string | null {
  const m = report?.merged;
  if (!m || !(m.patients > 0)) return null;
  const where = m.patients === 1 ? 'an existing chart' : `${n(m.patients)} existing charts`;
  return `${plural(m.records ?? 0, 'record', 'records')} added to ${where}`;
}

export function mergedKeptNote(report: JobReport | null | undefined): string | null {
  const count = report?.merged?.patients ?? 0;
  if (!(count > 0)) return null;
  return count === 1 ? 'The chart you chose to add to was kept.' : 'The charts you chose to add to were kept.';
}

/** A send's one line (the web's sendRunSummary). */
export function sendRunSummary(job: Pick<JobView, 'report' | 'counts'>): string {
  const patients = job.report?.send ?? [];
  if (!patients.length) {
    const all = Number(job.counts?.patients ?? 0) || 0;
    const allDone = Number(job.counts?.patientsDone ?? 0) || 0;
    const notReady = Number(job.counts?.notReady ?? 0) || 0;
    const total = Math.max(0, all - notReady);
    const done = Math.min(Math.max(0, Math.min(allDone, all || allDone) - notReady), total || allDone);
    const parts: string[] = [];
    if (total) parts.push(`${done} of ${total} ${total === 1 ? 'patient' : 'patients'}`);
    if (notReady) parts.push(`${notReady} not ready`);
    return parts.join(', ');
  }
  const ready = patients.filter(p => p.ready);
  const unchangedOne = (p: SendPatientReport) =>
    p.ready && p.items.length > 0 && p.items.every(i => i.outcome === 'unchanged' || i.outcome === 'not_sent');
  const unchanged = ready.filter(unchangedOne).length;
  const sent = ready.length - unchanged;
  const failed = ready.filter(p => p.items.some(i => i.outcome === 'refused' || i.outcome === 'failed')).length;
  const notReady = patients.length - ready.length;
  const parts: string[] = [];
  if (sent) parts.push(`${sent} sent`);
  if (failed) parts.push(`${failed} with failures`);
  if (unchanged) parts.push(`${unchanged} unchanged`);
  if (notReady) parts.push(`${notReady} not ready`);
  return parts.join(', ');
}

/** One short line for the past runs list (the web's runSummary). */
export function runSummary(job: Pick<JobView, 'kind' | 'status' | 'counts' | 'report'>): string {
  if (job.kind === 'api_export') {
    const { deleted, ...types } = job.counts ?? {};
    const parts = [countsLine(types)].filter(Boolean);
    if (typeof deleted === 'number' && deleted > 0) parts.push(`${n(deleted)} deleted`);
    return parts.join(' · ');
  }
  if (job.kind === 'export_all') {
    const files = job.report?.files ?? [];
    const lines = files.length
      ? files.reduce((sum, f) => sum + f.lines, 0)
      : Object.values(job.counts ?? {}).reduce((sum, v) => sum + (typeof v === 'number' ? v : 0), 0);
    if (!lines) return '';
    if (files.length) return `${n(lines)} records in ${files.length} ${files.length === 1 ? 'file' : 'files'}`;
    return isSteppable(job) ? `${n(lines)} records so far` : `${n(lines)} records`;
  }
  if (job.kind === 'send') return sendRunSummary(job);
  switch (job.status) {
    case 'undone': {
      const undo = undoSummary(job.report);
      if (!undo) return 'Undone';
      const removed = Object.values(undo.removed).reduce((sum, v) => sum + v, 0);
      const kept = undo.kept.reduce((sum, r) => sum + r.count, 0);
      return kept ? `Undone: ${removed} removed, ${kept} kept` : `Undone: ${removed} removed`;
    }
    case 'cancelled':
      return 'Cancelled before importing';
    case 'failed':
      return '';
    case 'done':
      return importOutcome(job.report);
    default:
      break;
  }
  if (!job.report) return '';
  const t = reportTotals(job.report);
  const parts = [`${t.new} new`, `${t.matched} already here`];
  if (t.skipped) parts.push(`${t.skipped} skipped`);
  if (t.failed) parts.push(`${t.failed} failed`);
  return parts.join(', ');
}

/** The preview's mission line (the web's missionLine). */
export function missionLine(
  missionId: string | null | undefined,
  missions: ReadonlyArray<{ id: string; name: string }>,
  kind: FhirJobKind = 'import_file',
): string {
  const head = kind === 'pull' ? 'Mission for new patients from OpenEMR' : 'Mission for imported patients';
  if (!missionId) return `${head}: none`;
  const m = missions.find(x => x.id === missionId);
  return m ? `${head}: ${m.name}` : `${head}: one that is no longer listed`;
}

/** The preview's first line. */
export function previewLine(report: JobReport | null | undefined): string | null {
  const rows = reportRows(report);
  if (rows.length === 0) return null;
  const t = reportTotals(report);
  const duplicates = report?.possibleDuplicates ?? [];
  if (t.new === 0 && duplicates.length === 0) return 'Everything in this file is already here. Importing adds nothing.';
  return `${n(t.new)} new, ${n(t.matched)} already here. Nothing is saved until you press Import.`;
}

export const LARGE_IMPORT_PATIENTS = 1000;
export const VERY_LARGE_IMPORT_PATIENTS = 5000;

/** The preview's warning for a big import or pull; null below 1,000 new patients. */
export function largeImportWarning(newPatients: number): { line: string; strongLine: string | null } | null {
  if (!(newPatients >= LARGE_IMPORT_PATIENTS)) return null;
  return {
    line: `${n(newPatients)} new patients. Every phone that signs in downloads them, which can take a while on a slow connection.`,
    strongLine: newPatients >= VERY_LARGE_IMPORT_PATIENTS ? 'This takes over a minute. Keep this section open.' : null,
  };
}

// ── People ──

const FILE_SOURCE_SYSTEM = 'urn:firstline:fhir-file';

/** Where an imported person came from: the file's organization, "A FHIR file", or the host. */
export function sourceLabel(sourceSystem: string, sourceName?: string | null): string {
  if (sourceName?.trim()) return sourceName.trim();
  if (sourceSystem === FILE_SOURCE_SYSTEM || sourceSystem.startsWith(`${FILE_SOURCE_SYSTEM}:`)) return 'A FHIR file';
  const host = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(sourceSystem);
  return host ? host[1] : sourceSystem;
}

// ── Files ──

export const IMPORT_EXTENSIONS = ['.json', '.ndjson', '.gz', '.zip'] as const;

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return '';
  const one = (x: number) => x.toFixed(1).replace(/\.0$/, '');
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${one(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${one(bytes / (1024 * 1024))} MB`;
  return `${one(bytes / (1024 * 1024 * 1024))} GB`;
}

/**
 * Content-free reason a picked file can't be sent, or null when it can. A size the picker did
 * not give (null) is left to the server, which refuses a file over the limit with 413.
 */
export function checkImportFile(file: { name: string; size: number | null }): string | null {
  const lower = file.name.toLowerCase();
  if (!IMPORT_EXTENSIONS.some(ext => lower.endsWith(ext))) return 'Choose a .json, .ndjson, .ndjson.gz or .zip file.';
  if (file.size === 0) return 'The file is empty.';
  if (file.size != null && file.size > IMPORT_LIMITS.maxFileBytes) {
    return `The file is larger than ${formatBytes(IMPORT_LIMITS.maxFileBytes)}.`;
  }
  return null;
}

export const IMPORT_LIMIT_LINE = `Up to ${formatBytes(IMPORT_LIMITS.maxFileBytes)}. The uploaded file is deleted when the run ends, or after a week.`;

/** The upload's progress line: "Uploading 3.2 MB of 12 MB · 26%". */
export function uploadProgressText(sent: number, total: number): string {
  if (!(total > 0)) return 'Uploading…';
  const percent = Math.max(0, Math.min(100, Math.floor((sent / total) * 100)));
  return `Uploading ${formatBytes(Math.min(sent, total))} of ${formatBytes(total)} · ${percent}%`;
}

/** Content type for an import file, from its name (the server reads the name, not this). */
export function importFileType(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.gz')) return 'application/gzip';
  if (lower.endsWith('.ndjson')) return 'application/x-ndjson';
  return 'application/json';
}

/** The local name a downloaded export file gets: "<Type>.ndjson", letters and digits only. */
export function exportFileName(resourceType: string): string {
  const safe = resourceType.replace(/[^A-Za-z0-9]/g, '') || 'export';
  return `${safe}.ndjson`;
}

export const EXPORT_FILES_LINE = `Each tap makes a fresh download link that works for one hour. The files are deleted after ${UPLOAD_RETENTION_DAYS} days.`;

// ── OpenEMR ──

/** The OpenEMR part's status lines, from the connection read. */
export function connectionLines(answer: ConnectionResponse | null): { title: string; lines: string[]; canPull: boolean } {
  if (!answer) return { title: 'OpenEMR', lines: [], canPull: false };
  if (!answer.configured) {
    return {
      title: 'OpenEMR is not set up on this server',
      lines: ['Connecting to OpenEMR needs a setting on the server first. The web admin says which.'],
      canPull: false,
    };
  }
  const c = answer.connection;
  if (!c) {
    return {
      title: 'Not connected to OpenEMR',
      lines: ['Connect your OpenEMR on the web admin: it takes a few steps in both systems.'],
      canPull: false,
    };
  }
  const software = [c.serverSoftware, c.serverVersion].filter(Boolean).join(' ');
  const lines = [software ? `${c.baseUrl} · ${software}` : c.baseUrl];
  lines.push(c.send.signedIn ? `Signed in to send${c.send.signedInAs ? ` as ${c.send.signedInAs}` : ''}` : 'Not signed in to send');
  if (c.pull.lastPullAt) lines.push(`Last pull ${c.pull.lastPullAt.slice(0, 10)}`);
  if (c.lastError) lines.push(`Last problem: ${c.lastError}`);
  return { title: 'Connected to OpenEMR', lines, canPull: !!c.pull.clientId };
}
