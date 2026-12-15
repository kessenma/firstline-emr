// lib/fhir/api/bulk/step.ts
//
// The `api_export` job step (Phase 7, RD9, RD19): one call per status poll. First the export-all
// step over the sources of the requested types, with the client's filter worked out again at
// every step (a client narrowed or revoked mid-export applies at once, RD6); then, in the step
// that finishes the output, the `deleted` file (`_since` exports only, S9) and the information
// lines (`error` file). Files go under `fhir-api-export/<job>/` (storage.ts). Each line carries
// `meta.versionId` (version.ts), as a read gives the resource.

import { and, asc, eq, gt, inArray, isNotNull, lte } from "drizzle-orm";
import type { OperationOutcome } from "fhir/r4";
import { fhirDeletedResources, type FhirJob } from "@/db/schema";
import { createExportAllStep, type ExportAllCursor, type ExportSource } from "../../export/exportAll";
import type { JobCounts, JobReport, StepFunction, StepResult } from "../../jobs/types";
import { DELETED_FILE_NAME, ERROR_FILE_NAME, deletedBundles, deletionVisible, resourceKey, type DeletionView } from "../rules";
import type { ApiClient, ApiFilter, DeletionRecord } from "../types";
import { loadJobClient, optionsOf, type BulkDb, type StoredExportOptions } from "./jobs";
import { forExportStep, jobBasePath, readLines, type BulkStorage } from "./storage";
import { withVersionIds } from "../version";

export interface ApiExportCursor extends Record<string, unknown> {
  phase: "output" | "finish";
  /** The export-all step's cursor. */
  out: ExportAllCursor | null;
  deleted: { key: string; lines: number; entries: number } | null;
  errors: { key: string; lines: number } | null;
}

export interface ApiExportStepDeps {
  db: BulkDb;
  storage: BulkStorage | (() => Promise<BulkStorage>);
  /** Every export source (export/sources.ts → databaseSources); the step keeps the job's types. */
  sources: () => ExportSource[] | Promise<ExportSource[]>;
  batchSize?: number;
  elapsed?: () => number;
}

/** Which rows a step reads for this job and client now (RD6, RD10, RD21). */
export function filterForJob(
  options: Pick<StoredExportOptions, "level" | "group" | "since" | "until" | "transactionTime">,
  client: Pick<ApiClient, "patientScope" | "missionIds">,
): ApiFilter {
  const scoped = client.patientScope === "all" ? null : [...client.missionIds];
  let missionIds: string[] | null = scoped;
  if (options.level === "group") {
    // A Group export reads the mission's patients, while the mission is in the client's scope.
    missionIds = options.group && (scoped === null || scoped.includes(options.group)) ? [options.group] : [];
  }
  return {
    missionIds,
    ...(options.since ? { since: new Date(options.since) } : {}),
    until: new Date(options.until ?? options.transactionTime),
  };
}

/** A source whose resources carry `meta.versionId`, as reads and searches give them. */
export function versionedSource(source: ExportSource): ExportSource {
  return {
    ...source,
    async fetch(afterId, limit, ctx, filter) {
      const rows = await source.fetch(afterId, limit, ctx, filter);
      return rows.map((row) => ({ ...row, resources: withVersionIds(row.resources) }));
    },
  };
}

function readCursor(raw: unknown): ApiExportCursor {
  const c = (raw && typeof raw === "object" ? raw : {}) as Partial<ApiExportCursor>;
  return {
    phase: c.phase === "finish" ? "finish" : "output",
    out: (c.out as ExportAllCursor | null | undefined) ?? null,
    deleted: c.deleted ?? null,
    errors: c.errors ?? null,
  };
}

function information(text: string): OperationOutcome {
  return { resourceType: "OperationOutcome", issue: [{ severity: "information", code: "informational", diagnostics: text }] };
}

/** Deletion records the client may see in this export (RD19), in `id` order. */
export async function visibleDeletions(
  db: BulkDb,
  view: DeletionView,
  batch = 5_000,
): Promise<DeletionRecord[]> {
  if (view.patientScope === "missions" && view.missionIds.length === 0) return [];
  if (view.level === "group" && !view.group) return [];
  const out: DeletionRecord[] = [];
  let after = 0;
  for (;;) {
    const rows = await db
      .select()
      .from(fhirDeletedResources)
      .where(
        and(
          gt(fhirDeletedResources.id, after),
          gt(fhirDeletedResources.deletedAt, view.since),
          lte(fhirDeletedResources.deletedAt, view.until),
          inArray(fhirDeletedResources.resourceType, [...view.types]),
          view.level !== "system" ? isNotNull(fhirDeletedResources.patientId) : undefined,
          view.level === "group" && view.group ? eq(fhirDeletedResources.missionId, view.group) : undefined,
          view.patientScope === "missions" ? inArray(fhirDeletedResources.missionId, [...view.missionIds]) : undefined,
        ),
      )
      .orderBy(asc(fhirDeletedResources.id))
      .limit(batch);
    for (const r of rows) {
      const record: DeletionRecord = {
        id: r.id,
        resourceType: r.resourceType,
        resourceId: r.resourceId,
        patientId: r.patientId,
        missionId: r.missionId,
        deletedAt: r.deletedAt,
      };
      // The SQL narrows; the pure rule decides (the same rule the unit tests pin down).
      if (deletionVisible(record, view)) out.push(record);
    }
    if (rows.length < batch) break;
    after = rows[rows.length - 1].id;
  }
  return out;
}

/** Keys (`Type/id`) among `candidates` that are in the job's output files (S9: not in both). */
async function keysInOutput(
  storage: BulkStorage,
  files: ReadonlyArray<{ resourceType: string; key: string }>,
  candidates: ReadonlySet<string>,
): Promise<Set<string>> {
  const found = new Set<string>();
  const types = new Set([...candidates].map((k) => k.slice(0, k.indexOf("/"))));
  for (const file of files) {
    if (!types.has(file.resourceType)) continue;
    for await (const line of readLines(storage, file.key)) {
      let id: unknown;
      try {
        id = (JSON.parse(line) as { id?: unknown }).id;
      } catch {
        continue;
      }
      if (typeof id !== "string") continue;
      const key = `${file.resourceType}/${id}`;
      if (candidates.has(key)) found.add(key);
    }
  }
  return found;
}

export function createApiExportStep(deps: ApiExportStepDeps): StepFunction<ApiExportCursor> {
  const storageOf = async () => (typeof deps.storage === "function" ? deps.storage() : deps.storage);

  return async (job: FhirJob, ctx): Promise<StepResult<ApiExportCursor>> => {
    const options = optionsOf(job);
    const cursor = readCursor(job.cursor);
    const client = await loadJobClient(deps.db, job.apiClientId);
    if (!client || client.revokedAt) throw new Error("The API client was revoked");
    const filter = filterForJob(options, client);
    const storage = await storageOf();
    let counts: JobCounts = { ...((job.counts as JobCounts | null) ?? {}) };

    if (cursor.phase === "output") {
      const all = await deps.sources();
      const sources = all.filter((s) => options.types.includes(s.resourceType)).map(versionedSource);
      const inner = createExportAllStep({
        sources,
        storage: forExportStep(storage),
        batchSize: deps.batchSize,
        elapsed: deps.elapsed,
        filterFor: () => filter,
      });
      const result = await inner({ ...job, cursor: cursor.out }, ctx);
      cursor.out = result.cursor;
      counts = { ...result.counts };
      if (!result.done) return { cursor, done: false, counts, nextStatus: "running" };
      cursor.phase = "finish";
    }

    const files = cursor.out?.files ?? [];
    const now = ctx.now();
    // Information lines worked out at the kick-off (RD10, RD22, types left out, ignored parameters).
    const notes = [...(options.notes ?? [])];
    const basePath = jobBasePath(job.id);

    if (options.askedSince && options.since) {
      const view: DeletionView = {
        patientScope: client.patientScope,
        missionIds: client.missionIds,
        level: options.level,
        group: options.group,
        types: options.types,
        since: new Date(options.since),
        until: new Date(options.until ?? options.transactionTime),
      };
      const records = await visibleDeletions(deps.db, view);
      const candidates = new Set(records.map(resourceKey));
      const inOutput = candidates.size ? await keysInOutput(storage, files, candidates) : new Set<string>();
      const bundles = deletedBundles(records, { inOutput: (k) => inOutput.has(k), now });
      if (bundles.length) {
        const key = await storage.put(basePath, DELETED_FILE_NAME, bundles.map((b) => JSON.stringify(b)).join("\n") + "\n");
        const entries = bundles.reduce((n, b) => n + b.entry.length, 0);
        cursor.deleted = { key, lines: bundles.length, entries };
        counts.deleted = entries;
      }
    }
    if (notes.length) {
      const key = await storage.put(basePath, ERROR_FILE_NAME, notes.map((n) => JSON.stringify(information(n))).join("\n") + "\n");
      cursor.errors = { key, lines: notes.length };
    }

    const report: JobReport = { byType: {}, files, notes: [] };
    return { cursor, done: true, counts, nextStatus: "done", report };
  };
}

let defaultStep: StepFunction<ApiExportCursor> | null = null;

/**
 * The `api_export` step the runner registers (`StepRegistry.apiExport`, wired by the lead in
 * jobs/stepModules.ts). The database, sources and storage load on first use.
 */
export const apiExportStep: StepFunction = async (job, ctx) => {
  if (!defaultStep) {
    const [{ db }, { databaseSources }, { storageServiceBulkStorage }] = await Promise.all([
      import("@/db"),
      import("../../export/sources"),
      import("./storage"),
    ]);
    const storage = await storageServiceBulkStorage();
    defaultStep = createApiExportStep({ db: db as unknown as BulkDb, storage, sources: databaseSources });
  }
  return defaultStep(job, ctx);
};
