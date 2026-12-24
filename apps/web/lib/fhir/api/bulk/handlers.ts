// lib/fhir/api/bulk/handlers.ts
//
// The bulk export routes of the read-only FHIR API (Phase 7 → Bulk export flow; Bulk Data S5–S9):
//   GET    /api/fhir/$export, /Patient/$export, /Group/<mission>/$export   kick-off → 202
//   GET    /api/fhir/bulk/<job>          status: one step per poll → 202, or 200 + manifest
//   DELETE /api/fhir/bulk/<job>          cancel a running export, or delete a finished one's files
//   GET    /api/fhir/bulk/<job>/<file>   a file, streamed, gzip when asked
// Only the client that started an export sees it (another client: 404). Exports advance only when
// the client polls (RD9); polls closer than POLL_MIN_S get 429; one running export per client and
// two per server (429 + Retry-After). Files are kept BULK_KEEP_H after the export finishes.
//
// Wiring (the lead, lib/fhir/api/handlers.ts): `export`, `status`, `cancel`, `file` from
// `bulkHandlers`; the step in jobs/stepModules.ts as `apiExport: apiExportStep` (bulk/step.ts).

import type { OperationOutcome } from "fhir/r4";
import { canCreateApiExport, type StepRegistry } from "../../jobs/registry";
import { stepJob, type Transition } from "../../jobs/runner";
import type { FhirJob } from "@/db/schema";
import { missions } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { ApiHandler, HandlerContext } from "../handlers";
import type { ApiExportOptions } from "../api";
import { apiErrorResponse, FHIR_JSON } from "../errors";
import { requireApiClient, type GuardHooks } from "../guard";
import { allows, readableTypes } from "../scopes";
import { BULK_KEEP_H, BULK_RETRY_AFTER_S, BULK_STEP_MS, FHIR_API_PATH, POLL_MIN_S } from "../constants";
import { buildManifest, bulkStatusUrl, deletionsKeptFrom, DELETED_FILE_NAME, ERROR_FILE_NAME, exportWindow } from "../rules";
import { checkKickoff } from "./params";
import { storedFileResponse } from "@/lib/storage/fileResponse";
import {
  ACTIVE_STATUSES,
  cancelExport,
  cleanupIfClientGone,
  deleteJobFiles,
  lastRestoreAt,
  loadClientJob,
  logApiExport,
  optionsOf,
  startExport,
  takePoll,
  type BulkDb,
  type StoredExportOptions,
} from "./jobs";
import type { ApiExportCursor } from "./step";
import type { BulkStorage } from "./storage";
import { maybeSweep } from "./sweep";

export interface BulkDeps {
  db: BulkDb;
  /** Null when object storage isn't configured (bulk then answers 501, RD15). */
  storage: () => Promise<BulkStorage | null>;
  /** The runner's step functions; `apiExport` absent = bulk answers 501. */
  steps: () => Promise<StepRegistry>;
  /** Guard hooks (rate, usage); the guard's own default when absent. */
  hooks?: GuardHooks;
  /** One step's budget (BULK_STEP_MS). */
  budgetMs?: number;
  /** Run the throttled sweep on bulk requests (default true). */
  sweep?: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOUR_MS = 60 * 60 * 1000;

const isActive = (job: Pick<FhirJob, "status">) => (ACTIVE_STATUSES as readonly string[]).includes(job.status);

/** Whether `Accept-Encoding` allows gzip (S7: files plain or gzip). */
export function acceptsGzip(header: string | null | undefined): boolean {
  if (!header) return false;
  for (const part of header.split(",")) {
    const [name, ...params] = part.trim().toLowerCase().split(";").map((p) => p.trim());
    if (name !== "gzip" && name !== "*") continue;
    const q = params.find((p) => p.startsWith("q="));
    if (!q || Number(q.slice(2)) > 0) return true;
  }
  return false;
}

/** `X-Progress` (S6: under 100 characters, content-free). */
export function progressText(job: Pick<FhirJob, "status" | "counts">): string {
  if (job.status === "queued") return "Queued";
  const lines = Object.entries((job.counts as Record<string, number> | null) ?? {})
    .filter(([k]) => k !== "deleted")
    .reduce((n, [, v]) => n + (typeof v === "number" ? v : 0), 0);
  return `Running: ${lines} resources written`;
}

/** The server address for mappers (`meta.source`), from the API base (RF12). */
function serverUrlOf(fhirBase: string): string {
  return fhirBase.endsWith(FHIR_API_PATH) ? fhirBase.slice(0, -FHIR_API_PATH.length) : fhirBase;
}

/** The kick-off URL for the manifest's `request`, on the server's public address. */
function requestUrlOf(request: Request, fhirBase: string): string {
  const url = new URL(request.url);
  const at = url.pathname.indexOf(FHIR_API_PATH);
  const path = at >= 0 ? url.pathname.slice(at + FHIR_API_PATH.length) : url.pathname;
  return `${fhirBase.replace(/\/+$/, "")}${path}${url.search}`;
}

function accepted(headers: Record<string, string>, text: string): Response {
  const body: OperationOutcome = {
    resourceType: "OperationOutcome",
    issue: [{ severity: "information", code: "informational", diagnostics: text }],
  };
  return new Response(JSON.stringify(body), {
    status: 202,
    headers: { "Content-Type": FHIR_JSON, "Cache-Control": "no-store", ...headers },
  });
}

/** Whether a finished export's files can still be served (not deleted, not past BULK_KEEP_H). */
function filesAvailable(job: FhirJob, options: StoredExportOptions, now: Date): boolean {
  if (job.status !== "done" || options.filesDeletedAt) return false;
  const finished = job.finishedAt ?? job.updatedAt;
  return now.getTime() - finished.getTime() < BULK_KEEP_H * HOUR_MS;
}

export function createBulkHandlers(getDeps: () => Promise<BulkDeps>) {
  const prepare = async (ctx: HandlerContext) => {
    const deps = await getDeps();
    const now = ctx.now();
    if (deps.sweep !== false) await maybeSweep(deps.db, deps.storage, now);
    return { deps, now };
  };
  const guard = (request: Request, interaction: "export" | "status" | "file", deps: BulkDeps, ctx: HandlerContext) =>
    requireApiClient(request, interaction, null, { db: deps.db, now: ctx.now, hooks: deps.hooks });

  /** On 401 for a job: if its client was revoked or deleted, cancel it and delete its files now. */
  const afterRefusal = async (response: Response, deps: BulkDeps, jobId: string, now: Date) => {
    if (response.status !== 401) return response;
    try {
      await cleanupIfClientGone(deps.db, await deps.storage(), jobId, now);
    } catch (err) {
      console.error("[fhir-api] bulk clean-up after a refused poll failed:", err instanceof Error ? err.name : "error");
    }
    return response;
  };

  const exportHandler: ApiHandler<"export"> = async (request, route, ctx) => {
    const { deps, now } = await prepare(ctx);
    const g = await guard(request, "export", deps, ctx);
    if (!g.ok) return g.response;
    const { client, granted, count } = g.ctx;
    if (!client.bulkAllowed) {
      await count(null, 0, "scope");
      return apiErrorResponse("forbidden", { detail: "Bulk export is off for this client." });
    }
    if (!canCreateApiExport(await deps.steps())) return apiErrorResponse("not_implemented");
    const storage = await deps.storage();
    if (!storage) return apiErrorResponse("not_implemented", { detail: "Bulk export needs object storage." });

    if (route.level === "group") {
      // RD21: Group.rs granted, the mission exists and is in the client's scope; else 404.
      const group = route.group ?? "";
      const inScope = client.patientScope === "all" || client.missionIds.includes(group);
      let exists = false;
      if (UUID.test(group) && inScope && allows(granted, client.resourceTypes, "Group", "r")) {
        const [m] = await deps.db.select({ id: missions.id }).from(missions).where(eq(missions.id, group)).limit(1);
        exists = !!m;
      }
      if (!exists) {
        await count("Group", 0, "not_found");
        return apiErrorResponse("not_found");
      }
    }

    const url = new URL(request.url);
    const check = checkKickoff({
      level: route.level,
      search: url.searchParams,
      prefer: request.headers.get("prefer"),
      readable: readableTypes(granted, client.resourceTypes),
    });
    if (!check.ok) {
      await count(null, 0, check.code === "forbidden" ? "scope" : "bad_request");
      return apiErrorResponse(check.code, { detail: check.detail || undefined });
    }

    const window = exportWindow({
      kickoff: now,
      since: check.since,
      until: check.until,
      lastRestoreAt: check.since ? await lastRestoreAt(deps.db) : null,
    });
    const notes = [...check.notes];
    if (check.since && !window.sinceHonoured) {
      notes.unshift(
        "_since is before the last backup restore on this server, so every record is exported; replace your copy.",
      );
    }
    if (window.since && !window.deletionsComplete) {
      const from = deletionsKeptFrom(now).toISOString().slice(0, 10);
      notes.push(`Deletions before ${from} are not listed; run an export without _since and replace your copy.`);
    }
    const base: ApiExportOptions = {
      level: route.level,
      ...(route.level === "group" ? { group: route.group } : {}),
      types: check.types,
      ...(window.since ? { since: window.since.toISOString() } : {}),
      until: window.until.toISOString(),
      transactionTime: window.transactionTime.toISOString(),
      request: requestUrlOf(request, ctx.fhirBase),
      scopeSnapshot: { patientScope: client.patientScope, missionIds: [...client.missionIds] },
    };
    const options: StoredExportOptions = { ...base, notes, askedSince: !!check.since };
    const started = await startExport(deps.db, { client, level: route.level, options, now });
    if (!started.ok) {
      await count(null, 0, "rate");
      return apiErrorResponse("too_many_requests", {
        retryAfterS: started.retryAfterS,
        detail: "An export is already running; wait for it to finish or cancel it.",
      });
    }
    await logApiExport(deps.db, { event: "started", jobId: started.job.id, clientId: client.id, detail: route.level });
    await count(null, 0);
    return accepted({ "Content-Location": bulkStatusUrl(ctx.fhirBase, started.job.id) }, "Export started.");
  };

  const statusHandler: ApiHandler<"status"> = async (request, route, ctx) => {
    const { deps, now } = await prepare(ctx);
    const g = await guard(request, "status", deps, ctx);
    if (!g.ok) return afterRefusal(g.response, deps, route.job, now);
    const { client, count } = g.ctx;
    let job = await loadClientJob(deps.db, route.job, client.id);
    if (!job || job.status === "cancelled" || optionsOf(job).filesDeletedAt) {
      await count(null, 0, "not_found");
      return apiErrorResponse("not_found");
    }
    if (!(await takePoll(deps.db, job.id, now))) {
      await count(null, 0, "rate");
      return apiErrorResponse("too_many_requests", { retryAfterS: POLL_MIN_S });
    }
    if (isActive(job)) {
      const stepped = await stepJob(job.id, {
        db: deps.db,
        steps: await deps.steps(),
        now: ctx.now,
        budgetMs: deps.budgetMs ?? BULK_STEP_MS,
        serverUrl: serverUrlOf(ctx.fhirBase),
        onTransition: async (saved: FhirJob, t: Transition) => {
          if (t.to === "done") {
            await logApiExport(deps.db, {
              event: "finished",
              jobId: saved.id,
              clientId: saved.apiClientId,
              counts: (saved.counts as Record<string, number> | null) ?? null,
            });
          } else if (t.to === "failed") {
            await logApiExport(deps.db, { event: "failed", jobId: saved.id, clientId: saved.apiClientId, detail: "step failed" });
          }
        },
      });
      job = stepped?.job ?? job;
    }
    await count(null, 0);
    if (isActive(job)) {
      return accepted({ "X-Progress": progressText(job), "Retry-After": String(BULK_RETRY_AFTER_S) }, "Export running.");
    }
    if (job.status === "failed") return apiErrorResponse("server_error", { detail: "The export failed; start a new one." });
    const options = optionsOf(job);
    if (!filesAvailable(job, options, now)) return apiErrorResponse("not_found");

    const cursor = (job.cursor ?? {}) as Partial<ApiExportCursor>;
    const finished = job.finishedAt ?? job.updatedAt;
    const manifest = buildManifest({
      fhirBase: ctx.fhirBase,
      jobId: job.id,
      transactionTime: new Date(options.transactionTime),
      request: options.request,
      files: (cursor.out?.files ?? []).map((f) => ({ resourceType: f.resourceType, lines: f.lines })),
      hadSince: !!options.askedSince,
      deletedLines: cursor.deleted?.lines ?? 0,
      errorLines: cursor.errors?.lines ?? 0,
    });
    return new Response(JSON.stringify(manifest), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        Expires: new Date(finished.getTime() + BULK_KEEP_H * HOUR_MS).toUTCString(),
      },
    });
  };

  const cancelHandler: ApiHandler<"cancel"> = async (request, route, ctx) => {
    const { deps, now } = await prepare(ctx);
    const g = await guard(request, "status", deps, ctx);
    if (!g.ok) return afterRefusal(g.response, deps, route.job, now);
    const { client, count } = g.ctx;
    const job = await loadClientJob(deps.db, route.job, client.id);
    if (!job || job.status === "cancelled" || optionsOf(job).filesDeletedAt) {
      await count(null, 0, "not_found");
      return apiErrorResponse("not_found");
    }
    const storage = await deps.storage();
    if (isActive(job)) {
      await cancelExport(deps.db, storage, job, "client", now);
    } else {
      if (storage) await deleteJobFiles(deps.db, storage, { id: job.id, lockedUntil: null }, now);
      await logApiExport(deps.db, { event: "cancelled", jobId: job.id, clientId: client.id, detail: "files deleted" });
    }
    await count(null, 0);
    return accepted({}, "Export cancelled and its files deleted.");
  };

  const fileHandler: ApiHandler<"file"> = async (request, route, ctx) => {
    const { deps, now } = await prepare(ctx);
    const g = await guard(request, "file", deps, ctx);
    if (!g.ok) return afterRefusal(g.response, deps, route.job, now);
    const { client, granted, count } = g.ctx;
    const job = await loadClientJob(deps.db, route.job, client.id);
    const options = job ? optionsOf(job) : null;
    if (!job || !options || !filesAvailable(job, options, now)) {
      await count(null, 0, "not_found");
      return apiErrorResponse("not_found");
    }
    const cursor = (job.cursor ?? {}) as Partial<ApiExportCursor>;
    let key: string | undefined;
    let type: string | null = null;
    let lines = 0;
    if (route.file === DELETED_FILE_NAME) {
      key = cursor.deleted?.key;
      lines = cursor.deleted?.lines ?? 0;
    } else if (route.file === ERROR_FILE_NAME) {
      key = cursor.errors?.key;
      lines = cursor.errors?.lines ?? 0;
    } else {
      type = route.file.slice(0, -".ndjson".length);
      const file = (cursor.out?.files ?? []).find((f) => f.resourceType === type);
      key = file?.key;
      lines = file?.lines ?? 0;
      if (key && !allows(granted, client.resourceTypes, type, "r")) {
        // The token or the client no longer covers this type (narrowed since the kick-off).
        await count(type, 0, "scope");
        return apiErrorResponse("forbidden");
      }
    }
    const storage = key ? await deps.storage() : null;
    const stream = key && storage ? await storage.stream(key) : null;
    if (!stream) {
      await count(type, 0, "not_found");
      return apiErrorResponse("not_found");
    }
    await count(type, lines);
    const gzip = acceptsGzip(request.headers.get("accept-encoding"));
    const transfer: Record<string, string> = { Vary: "Accept-Encoding" };
    if (gzip) transfer["Content-Encoding"] = "gzip";
    const body = gzip ? stream.pipeThrough(new CompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>) : stream;
    return storedFileResponse(request.method === "HEAD" ? null : body, {
      fileName: route.file,
      file: { made: "export-file" },
      cacheControl: "no-store",
      transfer,
    });
  };

  return { export: exportHandler, status: statusHandler, cancel: cancelHandler, file: fileHandler };
}

/** The app's dependencies, loaded on first use. */
export async function defaultBulkDeps(): Promise<BulkDeps> {
  const [{ db }, { storageConfigured }, { storageServiceBulkStorage }, { defaultSteps }] = await Promise.all([
    import("@/db"),
    import("../../jobs/files"),
    import("./storage"),
    import("../../jobs/stepModules"),
  ]);
  let storage: BulkStorage | null = null;
  return {
    db: db as unknown as BulkDb,
    storage: async () => {
      if (!storageConfigured()) return null;
      storage ??= await storageServiceBulkStorage();
      return storage;
    },
    steps: async () => defaultSteps,
  };
}

/** The handlers the lead wires into API_HANDLERS (export, status, cancel, file). */
let appDeps: Promise<BulkDeps> | null = null;
export const bulkHandlers = createBulkHandlers(() => (appDeps ??= defaultBulkDeps()));
