// lib/fhir/jobs/service.ts
// What the admin data-exchange routes do (shapes in api.ts). Each mutating action writes one
// data_exchange_log row (D19): who, what, counts, no patient content.

import { noticeLink } from "@firstline/shared/notifications";
import { recordPullDone, recordPullUndone } from "@/lib/fhir/pull";
import { desc, eq, and, inArray, isNull, lt, ne, or, asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { users, missions } from "@/db/schema";
import {
  cliKeys,
  dataExchangeLog,
  fhirApiClients,
  fhirJobs,
  importedPractitioners,
  type FhirJob,
} from "@/db/schema/dataExchange";
import type { CliScope } from "@firstline/shared/cli";
import { notificationService } from "@/lib/NotificationService";
import { dismissHandOver, handOverJob } from "@/lib/cli/notices";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { IMPORT_LIMITS, type ApiExportListResponse, type JobView, type PractitionerView } from "./api";
import type { FhirJobKind, FhirJobStatus, JobReport } from "./types";
import { JobApiError, parseConfirmBody, resolveDecisions } from "./confirm";
import { parseExportAllOptions } from "./exportOptions";
import { FHIR_JOB_KINDS } from "./types";
import { AVAILABLE_KINDS } from "./registry";
import { loadJob, stepJob, undoJob, type JobsDb, type StepOutcome, type Transition } from "./runner";
import { defaultSteps, undoImport } from "./stepModules";
import {
  importSummaryMessage,
  numericCounts,
  shouldNotifyImportFinished,
  sourceNamesFromJobs,
  toJobView,
  lockSecondsLeft,
} from "./view";
import {
  deleteExportFiles,
  deleteJobUpload,
  storageConfigured,
  storeUpload,
  sweepExpiredFiles,
  uploadExtension,
  deleteObjectQuietly,
} from "./files";

export { JobApiError };

export interface Actor {
  userId: string;
  name: string | null;
  /** Set when the request came from the `firstline` CLI (Phase 8, CD6, CD9). */
  cli?: { keyId: string; keyName: string; scopes: CliScope[] };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertUuid(id: string, what = "job"): void {
  if (!UUID_RE.test(id)) throw new JobApiError(404, `No such ${what}`);
}

export async function actorFor(userId: string): Promise<Actor> {
  const [u] = await db
    .select({ firstName: users.firstName, lastName: users.lastName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const name = u ? `${u.firstName} ${u.lastName}`.trim() : null;
  return { userId, name: name || null };
}

// ── Log ──

type LogAction =
  | "export_all"
  | "import"
  | "undo_import"
  | "cancel"
  | "download"
  | "send"
  | "pull"
  | "api_export";
type LogOutcome = "succeeded" | "failed" | "started" | "partial";

export async function logExchange(
  actor: Actor | null,
  entry: {
    action: LogAction;
    outcome: LogOutcome;
    jobId: string;
    counts?: Record<string, unknown> | null;
    detail?: string;
  },
): Promise<void> {
  try {
    await db.insert(dataExchangeLog).values({
      action: entry.action,
      outcome: entry.outcome,
      userId: actor?.userId ?? null,
      userName: actor?.name ?? null,
      cliKeyId: actor?.cli?.keyId ?? null,
      jobId: entry.jobId,
      counts: entry.counts ? numericCounts(entry.counts) : null,
      detail: entry.detail ?? null,
    });
  } catch {
    console.error(`[fhir-jobs] could not write the exchange log for job ${entry.jobId}`);
  }
}

function logActionFor(kind: FhirJobKind): LogAction {
  if (kind === "send") return "send";
  if (kind === "pull") return "pull";
  if (kind === "api_export") return "api_export";
  return kind === "export_all" ? "export_all" : "import";
}

// ── Views ──

async function viewsFor(jobs: FhirJob[]): Promise<JobView[]> {
  const ids = [...new Set(jobs.map((j) => j.createdById).filter((x): x is string => !!x))];
  const names = new Map<string, string>();
  for (const id of ids) {
    const a = await actorFor(id);
    if (a.name) names.set(id, a.name);
  }
  // API exports are named after their client (the name an admin gave it when registering).
  const clientIds = [
    ...new Set(jobs.filter((j) => j.kind === "api_export").map((j) => j.apiClientId).filter((x): x is string => !!x)),
  ];
  const clientNames = new Map<string, string>();
  if (clientIds.length) {
    const rows = await db
      .select({ id: fhirApiClients.id, name: fhirApiClients.name })
      .from(fhirApiClients)
      .where(inArray(fhirApiClients.id, clientIds));
    for (const r of rows) clientNames.set(r.id, r.name);
  }
  // Runs started from the command line show the key's name (CD6).
  const keyIds = [...new Set(jobs.map((j) => j.cliKeyId).filter((x): x is string => !!x))];
  const keyNames = new Map<string, string>();
  if (keyIds.length) {
    const rows = await db.select({ id: cliKeys.id, name: cliKeys.name }).from(cliKeys).where(inArray(cliKeys.id, keyIds));
    for (const r of rows) keyNames.set(r.id, r.name);
  }
  const now = new Date();
  return jobs.map((j) => {
    const view = toJobView(
      j,
      j.createdById ? (names.get(j.createdById) ?? null) : null,
      now,
      j.apiClientId ? (clientNames.get(j.apiClientId) ?? null) : null,
    );
    return j.cliKeyId ? { ...view, commandLine: { keyName: keyNames.get(j.cliKeyId) ?? null } } : view;
  });
}

async function viewOf(job: FhirJob): Promise<JobView> {
  return (await viewsFor([job]))[0];
}

async function mustLoad(id: string): Promise<FhirJob> {
  assertUuid(id);
  const job = await loadJob(db as JobsDb, id);
  if (!job) throw new JobApiError(404, "No such job");
  return job;
}

export async function getJobView(id: string): Promise<JobView> {
  return viewOf(await mustLoad(id));
}

/** `?kind=` on GET /jobs (`firstline jobs --kind`): a job kind, or null for every kind; 400 otherwise. */
export function parseJobKindFilter(raw: string | null): FhirJobKind | null {
  if (raw === null || raw === "") return null;
  if (!(FHIR_JOB_KINDS as readonly string[]).includes(raw)) {
    throw new JobApiError(400, `Unknown job kind. Use one of: ${FHIR_JOB_KINDS.join(", ")}`);
  }
  return raw as FhirJobKind;
}

export async function listJobViews(limit: number, kind: FhirJobKind | null = null): Promise<JobView[]> {
  try {
    await sweepExpiredFiles(db as JobsDb, new Date());
  } catch {
    console.error("[fhir-jobs] file retention sweep failed");
  }
  const n = Math.min(Math.max(Number.isFinite(limit) ? Math.trunc(limit) : 20, 1), 100);
  // The job that automatic sending records its links under stays out of Past runs, and so do API
  // clients' bulk exports: the API clients panel lists those (listApiExportViews; Kyle,
  // 2026-12-15). Asked for by kind (`?kind=api_export`), they are listed.
  const jobs = await db
    .select()
    .from(fhirJobs)
    .where(
      and(
        sql`coalesce((${fhirJobs.options}->>'automatic')::boolean, false) = false`,
        kind ? eq(fhirJobs.kind, kind) : ne(fhirJobs.kind, "api_export"),
      ),
    )
    .orderBy(desc(fhirJobs.createdAt))
    .limit(n);
  return viewsFor(jobs);
}

/** Most API exports one page of the API clients panel asks for. */
export const API_EXPORTS_MAX = 200;

/**
 * API clients' bulk exports, newest first, for their own list under API clients: client, level,
 * status, counts, start and finish (toJobView → apiExport; no report, file or step). `more` says
 * whether older ones exist, so the panel can offer "Show more" by asking for a longer list.
 */
export async function listApiExportViews(limit: number): Promise<ApiExportListResponse> {
  const n = Math.min(Math.max(Number.isFinite(limit) ? Math.trunc(limit) : 20, 1), API_EXPORTS_MAX);
  const rows = await db
    .select()
    .from(fhirJobs)
    .where(eq(fhirJobs.kind, "api_export"))
    .orderBy(desc(fhirJobs.createdAt))
    .limit(n + 1);
  return { exports: await viewsFor(rows.slice(0, n)), more: rows.length > n };
}

// ── Create ──

function rejectUnavailableKind(kind: unknown): asserts kind is FhirJobKind {
  if (typeof kind !== "string" || !(FHIR_JOB_KINDS as readonly string[]).includes(kind)) {
    throw new JobApiError(400, "Unknown job kind");
  }
  if (!AVAILABLE_KINDS.includes(kind as FhirJobKind)) {
    throw new JobApiError(400, "not available yet");
  }
}

/**
 * Starts an export of all charts. `narrowing` is the request's optional `missionIds` / `types`
 * (Phase 8); without them the job is stored with `options: {}` exactly as before.
 */
export async function createExportAllJob(
  actor: Actor,
  kind: unknown,
  narrowing: { missionIds?: unknown; types?: unknown } = {},
): Promise<JobView> {
  rejectUnavailableKind(kind);
  if (kind !== "export_all") {
    throw new JobApiError(400, "Send an import file as a multipart form with kind=import_file");
  }
  const options = await parseExportAllOptions(narrowing, {
    existingMissionIds: async (ids) =>
      (await db.select({ id: missions.id }).from(missions).where(inArray(missions.id, ids))).map((m) => m.id),
    exportableTypes,
  });
  if (!storageConfigured()) {
    throw new JobApiError(400, "Object storage is not set up on this server, so exports can't be stored");
  }
  const [job] = await db
    .insert(fhirJobs)
    .values({ kind: "export_all", createdById: actor.userId, options, cliKeyId: actor.cli?.keyId ?? null })
    .returning();
  await logExchange(actor, { action: "export_all", outcome: "started", jobId: job.id });
  return viewOf(job);
}

/** Resource types export-all writes, in file order (its sources' types). */
async function exportableTypes(): Promise<string[]> {
  const { databaseSources } = await import("../export/sources");
  return [...new Set(databaseSources().map((s) => s.resourceType))];
}

export async function createImportJob(
  actor: Actor,
  form: { kind: unknown; file: unknown; missionId: unknown },
): Promise<JobView> {
  rejectUnavailableKind(form.kind);
  if (form.kind !== "import_file") {
    throw new JobApiError(400, "Only kind=import_file is sent as a form");
  }
  const file = form.file;
  if (!file || typeof file !== "object" || typeof (file as File).arrayBuffer !== "function") {
    throw new JobApiError(400, "Choose a file to import");
  }
  const upload = file as File;
  const ext = uploadExtension(upload.name ?? "");
  if (!ext) throw new JobApiError(400, "The file must be .json, .ndjson, .ndjson.gz or .zip");
  if (upload.size === 0) throw new JobApiError(400, "The file is empty");
  if (upload.size > IMPORT_LIMITS.maxFileBytes) {
    throw new JobApiError(413, `The file is larger than ${IMPORT_LIMITS.maxFileBytes / 1024 / 1024} MB`);
  }

  let missionId: string | null = null;
  if (typeof form.missionId === "string" && form.missionId.trim() !== "") {
    missionId = form.missionId.trim();
    if (!UUID_RE.test(missionId)) throw new JobApiError(400, "Unknown mission");
    const [m] = await db.select({ id: missions.id }).from(missions).where(eq(missions.id, missionId)).limit(1);
    if (!m) throw new JobApiError(400, "Unknown mission");
  }
  if (!storageConfigured()) {
    throw new JobApiError(400, "Object storage is not set up on this server, so files can't be imported");
  }

  const jobId = crypto.randomUUID();
  let key: string;
  try {
    key = await storeUpload(jobId, upload, ext);
  } catch {
    throw new JobApiError(502, "The file couldn't be stored. Try again.");
  }
  try {
    const [job] = await db
      .insert(fhirJobs)
      .values({
        id: jobId,
        kind: "import_file",
        createdById: actor.userId,
        cliKeyId: actor.cli?.keyId ?? null,
        fileKey: key,
        fileName: upload.name.slice(0, 255),
        fileSize: upload.size,
        options: { missionId },
      })
      .returning();
    await logExchange(actor, {
      action: "import",
      outcome: "started",
      jobId,
      counts: { bytes: upload.size },
      detail: ext.slice(1),
    });
    return viewOf(job);
  } catch (err) {
    await deleteObjectQuietly(key);
    throw err;
  }
}

// ── Step ──

/** What happens once per status change, after the step that caused it is saved. */
async function afterTransition(actor: Actor, job: FhirJob, t: Transition): Promise<void> {
  const action = logActionFor(job.kind);
  if (t.to === "done") {
    if (job.kind === "pull") await recordPullDone(job);
    if (job.kind === "import_file" || job.kind === "pull") await deleteJobUpload(db as JobsDb, job);
    await logExchange(actor, { action, outcome: "succeeded", jobId: job.id, counts: job.counts });
    if (job.kind === "import_file" && shouldNotifyImportFinished(job)) {
      await notificationService.sendToAdmins({
        type: "system_notification",
        title: "Import finished",
        message: importSummaryMessage(job),
        redirectTo: noticeLink("admin.fhir_import_finished"),
        sourceId: job.id,
      });
    }
  } else if (t.to === "failed") {
    await deleteJobUpload(db as JobsDb, job);
    await logExchange(actor, { action, outcome: "failed", jobId: job.id, counts: job.counts });
  } else if (t.to === "awaiting_confirmation") {
    await logExchange(actor, {
      action,
      outcome: "partial",
      jobId: job.id,
      counts: job.counts,
      detail: "preview ready",
    });
  }
}

export async function stepJobForUser(
  id: string,
  actor: Actor,
): Promise<{ job: JobView; outcome: StepOutcome; retryAfter: number | null }> {
  assertUuid(id);
  const existing = await loadJob(db as JobsDb, id);
  if (existing?.kind === "api_export") {
    // The client's own status polls move its export; an admin page never does.
    throw new JobApiError(409, "An API export moves on when its system checks on it");
  }
  const result = await stepJob(id, {
    db: db as JobsDb,
    steps: defaultSteps,
    serverUrl: getServerBaseUrl(),
    onTransition: (job, t) => afterTransition(actor, job, t),
  });
  if (!result) throw new JobApiError(404, "No such job");
  const retryAfter = result.outcome === "busy" ? lockSecondsLeft(result.job, new Date()) : null;
  return { job: await viewOf(result.job), outcome: result.outcome, retryAfter };
}

// ── Confirm, undo, cancel ──

function notLockedNow(now: Date) {
  return or(isNull(fhirJobs.lockedUntil), lt(fhirJobs.lockedUntil, now));
}

export async function confirmImport(id: string, actor: Actor, body: unknown): Promise<JobView> {
  const job = await mustLoad(id);
  const request = parseConfirmBody(body);
  if ((job.kind !== "import_file" && job.kind !== "pull") || job.status !== "awaiting_confirmation") {
    throw new JobApiError(409, "Only an import waiting for confirmation can be confirmed");
  }
  const report = (job.report as JobReport | null) ?? { byType: {} };
  const { duplicates, unknownKeys } = resolveDecisions(
    report.possibleDuplicates ?? [],
    request.decisions ?? [],
  );
  if (unknownKeys.length) {
    throw new JobApiError(400, "Some decisions don't match this import", unknownKeys.map((k) => `unknown incomingKey ${k}`));
  }
  const now = new Date();
  const decisions = duplicates.map((d) => ({ incomingKey: d.incomingKey, decision: d.decision }));
  const nextReport: JobReport = { ...report, ...(report.possibleDuplicates ? { possibleDuplicates: duplicates } : {}) };
  const [saved] = await db
    .update(fhirJobs)
    .set({
      status: "applying",
      options: { ...(job.options ?? {}), decisions },
      report: nextReport as unknown as Record<string, unknown>,
      updatedAt: now,
    })
    .where(and(eq(fhirJobs.id, id), eq(fhirJobs.status, "awaiting_confirmation"), notLockedNow(now)))
    .returning();
  if (!saved) throw new JobApiError(409, "This import was changed by someone else; reload it");
  // An admin decided: the command line's hand-over notice goes for every admin (CD16).
  await dismissHandOver(job);
  await logExchange(actor, {
    action: "import",
    outcome: "started",
    jobId: id,
    counts: {
      merge: decisions.filter((d) => d.decision === "merge").length,
      new: decisions.filter((d) => d.decision === "new").length,
    },
    detail: "confirmed",
  });
  return viewOf(saved);
}

export async function undoImportJob(id: string, actor: Actor): Promise<JobView> {
  assertUuid(id);
  const outcome = await undoJob(id, { db: db as JobsDb, undo: undoImport });
  if (!outcome.ok) {
    if (outcome.reason === "not_found") throw new JobApiError(404, "No such job");
    if (outcome.reason === "busy") throw new JobApiError(409, "Someone is already working on this job");
    throw new JobApiError(409, "Only a finished import can be undone");
  }
  await deleteJobUpload(db as JobsDb, outcome.job);
  if (outcome.job.kind === "pull") await recordPullUndone(outcome.job);
  await logExchange(actor, {
    action: "undo_import",
    outcome: outcome.result.kept.length ? "partial" : "succeeded",
    jobId: id,
    counts: {
      ...outcome.result.removed,
      kept: outcome.result.kept.reduce((n, k) => n + (k.count ?? 0), 0),
    },
  });
  return viewOf((await loadJob(db as JobsDb, id)) ?? outcome.job);
}

const CANCELLABLE: FhirJobStatus[] = ["queued", "running", "awaiting_confirmation"];

export async function cancelJob(id: string, actor: Actor): Promise<JobView> {
  const job = await mustLoad(id);
  if (job.kind === "api_export") {
    throw new JobApiError(409, "An API export is stopped by its system, or by revoking the system under API clients");
  }
  if (job.status === "applying") {
    throw new JobApiError(409, "An import being written can't be cancelled. Let it finish, then undo it.");
  }
  if (!CANCELLABLE.includes(job.status)) {
    throw new JobApiError(409, "This job has already ended");
  }
  const now = new Date();
  // A step in flight saves only while the status is still the one it claimed, so it can't
  // bring a cancelled job back.
  const [saved] = await db
    .update(fhirJobs)
    .set({ status: "cancelled", lockedUntil: null, finishedAt: now, updatedAt: now })
    .where(and(eq(fhirJobs.id, id), eq(fhirJobs.status, job.status)))
    .returning();
  if (!saved) throw new JobApiError(409, "The job moved on meanwhile; reload it");
  await dismissHandOver(job);
  if (saved.kind === "export_all") await deleteExportFiles(db as JobsDb, saved, "Cancelled; files removed.");
  else await deleteJobUpload(db as JobsDb, saved);
  await logExchange(actor, { action: "cancel", outcome: "succeeded", jobId: id, counts: saved.counts, detail: saved.kind });
  return viewOf((await loadJob(db as JobsDb, id)) ?? saved);
}

// ── Hand-over (CD16) ──

/**
 * Hands an import or pull waiting for confirmation over to the admins with one notice (CD16):
 * from an unattended command-line run, or from a web admin's "Leave for another admin" (who
 * doesn't get the notice; Kyle, 2026-12-15). Repeating it sends nothing new.
 */
export async function handOverToAdmins(id: string, actor: Actor): Promise<{ job: JobView; notified: boolean }> {
  const job = await mustLoad(id);
  if (job.kind !== "import_file" && job.kind !== "pull") {
    throw new JobApiError(409, "Only an import or a pull waiting for confirmation can be handed over");
  }
  if (job.status !== "awaiting_confirmation") {
    throw new JobApiError(409, "Only an import or a pull waiting for confirmation can be handed over");
  }
  const by = actor.cli ? { keyName: actor.cli.keyName } : { admin: { userId: actor.userId, name: actor.name } };
  const notified = await handOverJob(db, job, by, { now: new Date() });
  return { job: await viewOf((await loadJob(db as JobsDb, id)) ?? job), notified };
}

/** The kind of a job, for routes that check a command-line key's scope per kind. */
export async function jobKindOf(id: string): Promise<FhirJobKind> {
  return (await mustLoad(id)).kind;
}

// ── Download ──

/**
 * One file of a finished export, logged as a download. The route answers it as a signed link
 * (the web page) or streams it through the app (`?stream=1`, the command line).
 */
export async function exportFileFor(
  id: string,
  resourceType: string,
  actor: Actor,
): Promise<{ resourceType: string; key: string; lines: number }> {
  const job = await mustLoad(id);
  if (job.kind !== "export_all") throw new JobApiError(404, "Only an export has files");
  if (job.status !== "done") throw new JobApiError(409, "The export hasn't finished");
  if (!/^[A-Za-z]{1,64}$/.test(resourceType)) throw new JobApiError(404, "No such file");
  const file = ((job.report as JobReport | null)?.files ?? []).find(
    (f) => f.resourceType === resourceType,
  );
  if (!file?.key) throw new JobApiError(404, "No such file (export files are kept for 7 days)");
  await logExchange(actor, {
    action: "download",
    outcome: "succeeded",
    jobId: id,
    counts: { lines: file.lines },
    detail: resourceType,
  });
  return { resourceType, key: file.key, lines: file.lines };
}

// ── Practitioners ──

/** Names of the organizations the practitioners' files came from (stored on each import's report). */
async function sourceNamesFor(rows: Array<{ createdByJobId: string | null }>) {
  const ids = [...new Set(rows.map((r) => r.createdByJobId).filter((x): x is string => !!x))];
  const jobs = ids.length
    ? await db
        .select({ id: fhirJobs.id, report: fhirJobs.report })
        .from(fhirJobs)
        .where(inArray(fhirJobs.id, ids))
    : [];
  return sourceNamesFromJobs(jobs);
}

export async function listPractitionerViews(): Promise<PractitionerView[]> {
  const rows = await db
    .select()
    .from(importedPractitioners)
    .orderBy(asc(importedPractitioners.name))
    .limit(1000);
  const names = await sourceNamesFor(rows);
  return rows.map((r) => ({
    id: r.id,
    sourceSystem: r.sourceSystem,
    sourceName:
      (r.createdByJobId ? names.byJob.get(r.createdByJobId) : undefined) ??
      names.bySystem.get(r.sourceSystem) ??
      null,
    name: r.name,
    role: r.role,
    email: r.email,
    phone: r.phone,
    recordCount: r.recordCount,
    linkedUserId: r.linkedUserId,
    createdAt: r.createdAt.toISOString(),
  }));
}
