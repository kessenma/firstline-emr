// Docs: https://docs.firstline.care/openemr/export/
// lib/fhir/export/exportAll.ts
//
// Export-all as a job step (D7): every chart as NDJSON, one file per FHIR resource type, written
// to object storage. Each call does as much as fits in the budget and returns a cursor; the
// runner (P2-C) stores it and calls again until done. A crash or deploy between steps loses
// nothing: rows after the stored cursor are read again, and parts written by a step whose cursor
// was never saved are deleted when the job finishes.
//
// Sources are read in order, grouped by resource type, each by keyset (`key > after`). Lines of
// the type being written are kept in memory within a step; when a step ends mid-type they go to
// a part object, and the parts are joined into the type's file when its last source is done.
// Types with no lines get no file (as in FHIR bulk export).

import type { FhirJob } from "@/db/schema/dataExchange";
import type { FhirResource } from "../types";
import type { JobCounts, JobReport, MapperContext, StepFunction, StepResult } from "../jobs/types";
import { EXPORT_LEAVES_OUT } from "./patientBundle";
import type { ApiFilter } from "../api/types";

/** One batch of mapped rows from a source, in key order. */
export interface SourceRow {
  /** Keyset position of the row (its id); the next batch starts after it. */
  key: string;
  resources: FhirResource[];
}

export interface ExportSource {
  /** Stable name, part of the cursor; e.g. "list-items:problem". */
  name: string;
  resourceType: string;
  /**
   * The next batch after `after`. `filter` narrows the rows for the read-only API (Phase 7,
   * RD7); export-all passes none and gets every row.
   */
  fetch(after: string | null, limit: number, ctx: MapperContext, filter?: ApiFilter): Promise<SourceRow[]>;
}

/** The slice of object storage the step needs. */
export interface ExportStorage {
  /** Stores `body` and returns the object key. */
  put(basePath: string, fileName: string, body: string): Promise<string>;
  /** Reads an object back (parts only); null when missing. */
  get(key: string): Promise<string | null>;
  remove(key: string): Promise<void>;
  /** Keys under a prefix, for removing parts a crashed step left behind. */
  list?(prefix: string): Promise<string[]>;
}

export interface ExportAllCursor extends Record<string, unknown> {
  /** Index into the sources list. */
  source: number;
  /** Name of that source, checked on resume (the list must not have changed). */
  sourceName: string | null;
  after: string | null;
  /** Lines written so far per type (finished and in progress). */
  lines: Record<string, number>;
  /** Part objects of the type in progress, in order. */
  parts: string[];
  /** Finished files. */
  files: Array<{ resourceType: string; key: string; lines: number }>;
  /** Object-key prefix under which this job writes, once known. */
  prefix: string | null;
}

export interface ExportAllDeps {
  sources: ExportSource[];
  storage: ExportStorage;
  /** Rows per fetch. */
  batchSize?: number;
  /** Clock for the budget; defaults to Date.now. */
  elapsed?: () => number;
  /**
   * Rows to read for the API's bulk export (P7-C), worked out again at every step so a client's
   * narrowed scope applies at once (RD6). Export-all passes none.
   */
  filterFor?: (job: FhirJob) => Promise<ApiFilter | undefined> | ApiFilter | undefined;
}

export const EXPORT_CONTENT_TYPE = "application/fhir+ndjson";
const DEFAULT_BATCH = 200;

/** Content-free notes for the admin report once the export is done. */
export const EXPORT_ALL_NOTES: readonly string[] = [
  `Left out: ${EXPORT_LEAVES_OUT.join(", ")}.`,
];

export function exportBasePath(jobId: string): string {
  return `fhir-export/${jobId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

function initialCursor(): ExportAllCursor {
  return { source: 0, sourceName: null, after: null, lines: {}, parts: [], files: [], prefix: null };
}

function readCursor(raw: unknown, sources: ExportSource[]): ExportAllCursor {
  if (!raw || typeof raw !== "object") return initialCursor();
  const c = raw as Partial<ExportAllCursor>;
  const cursor: ExportAllCursor = {
    source: typeof c.source === "number" ? c.source : 0,
    sourceName: typeof c.sourceName === "string" ? c.sourceName : null,
    after: typeof c.after === "string" ? c.after : null,
    lines: { ...(c.lines ?? {}) },
    parts: [...(c.parts ?? [])],
    files: [...(c.files ?? [])],
    prefix: typeof c.prefix === "string" ? c.prefix : null,
  };
  if (cursor.source < sources.length && cursor.sourceName && sources[cursor.source].name !== cursor.sourceName) {
    throw new Error("Export sources changed since the job started");
  }
  return cursor;
}

function prefixOf(key: string): string {
  return key.slice(0, key.lastIndexOf("/") + 1);
}

/**
 * Builds the step function over the given sources and storage. `exportAllStep` below is this
 * with the database sources and `storageService`.
 */
export function createExportAllStep(deps: ExportAllDeps): StepFunction<ExportAllCursor> {
  const { sources, storage } = deps;
  const batchSize = deps.batchSize ?? DEFAULT_BATCH;
  const elapsedClock = deps.elapsed ?? (() => Date.now());

  return async (job: FhirJob, ctx): Promise<StepResult<ExportAllCursor>> => {
    const started = elapsedClock();
    const mapperCtx: MapperContext = { serverUrl: ctx.serverUrl, now: ctx.now };
    const cursor = readCursor(job.cursor, sources);
    const filter = deps.filterFor ? await deps.filterFor(job) : undefined;
    const basePath = exportBasePath(job.id);
    let buffer: string[] = [];

    const putPart = async (type: string) => {
      if (buffer.length === 0) return;
      const key = await storage.put(
        basePath,
        `${type}.part-${String(cursor.parts.length + 1).padStart(4, "0")}.ndjson`,
        buffer.join("\n") + "\n",
      );
      cursor.prefix ??= prefixOf(key);
      cursor.parts.push(key);
      buffer = [];
    };

    const finishType = async (type: string) => {
      const lines = cursor.lines[type] ?? 0;
      if (lines === 0) {
        buffer = [];
        cursor.parts = [];
        return;
      }
      let body = buffer.join("\n") + (buffer.length ? "\n" : "");
      if (cursor.parts.length) {
        const parts: string[] = [];
        for (const key of cursor.parts) {
          const text = await storage.get(key);
          if (text === null) throw new Error("An export part is missing from storage");
          parts.push(text);
        }
        body = parts.join("") + body;
      }
      const key = await storage.put(basePath, `${type}.ndjson`, body);
      cursor.prefix ??= prefixOf(key);
      for (const part of cursor.parts) await storage.remove(part);
      cursor.files.push({ resourceType: type, key, lines });
      cursor.parts = [];
      buffer = [];
    };

    while (cursor.source < sources.length) {
      const source = sources[cursor.source];
      cursor.sourceName = source.name;
      const rows = await source.fetch(cursor.after, batchSize, mapperCtx, filter);
      for (const row of rows) {
        for (const resource of row.resources) {
          if (resource.resourceType !== source.resourceType) {
            throw new Error(`Source ${source.name} produced a ${resource.resourceType}`);
          }
          buffer.push(JSON.stringify(resource));
          cursor.lines[source.resourceType] = (cursor.lines[source.resourceType] ?? 0) + 1;
        }
      }
      if (rows.length) cursor.after = rows[rows.length - 1].key;

      if (rows.length < batchSize) {
        // Source done; finish the type when the next source writes another one.
        const next = sources[cursor.source + 1];
        cursor.source += 1;
        cursor.after = null;
        cursor.sourceName = next?.name ?? null;
        if (!next || next.resourceType !== source.resourceType) await finishType(source.resourceType);
      }
      if (elapsedClock() - started >= ctx.budgetMs) break;
    }

    const done = cursor.source >= sources.length;
    if (!done) await putPart(sources[cursor.source].resourceType);

    const counts: JobCounts = { ...cursor.lines };
    if (!done) return { cursor, done: false, counts, nextStatus: "running" };

    // Remove anything under this job's prefix that isn't a finished file (parts of a step whose
    // cursor was never saved).
    if (storage.list && cursor.prefix) {
      const keep = new Set(cursor.files.map((f) => f.key));
      for (const key of await storage.list(cursor.prefix)) {
        if (!keep.has(key)) await storage.remove(key);
      }
    }
    const report: JobReport = {
      byType: {},
      files: cursor.files,
      notes: [...EXPORT_ALL_NOTES],
    };
    return { cursor, done: true, counts, nextStatus: "done", report };
  };
}

/** Object storage through the app's storageService (imported when first used). */
export async function storageServiceAdapter(): Promise<ExportStorage> {
  const { storageService } = await import("@/lib/storage");
  return {
    async put(basePath, fileName, body) {
      const result = await storageService.upload({
        file: Buffer.from(body, "utf8"),
        fileName,
        contentType: EXPORT_CONTENT_TYPE,
        basePath,
      });
      return result.filePath;
    },
    async get(key) {
      const object = await storageService.getSmallObject(key, 1024 * 1024 * 1024);
      return object ? object.body.toString("utf8") : null;
    },
    async remove(key) {
      await storageService.deleteObject(key);
    },
    async list(prefix) {
      const { files } = await storageService.listAllFiles(prefix);
      return files.map((f) => f.key);
    },
  };
}

let defaultDeps: ExportAllDeps | null = null;
let defaultStep: StepFunction<ExportAllCursor> | null = null;

/**
 * Narrowing an export-all job may carry (Phase 8: `firstline export all --mission … --types …`).
 * Stored in `fhir_jobs.options`; a job without them exports every chart and type, as before.
 */
export type ExportAllJobOptions = {
  /** Only patients in these missions (and only these missions' Locations). */
  missionIds?: string[];
  /** Only these FHIR resource types. */
  types?: string[];
};

/** The narrowing stored on a job; `{}` when there is none. */
export function exportAllOptionsOf(job: Pick<FhirJob, "options">): ExportAllJobOptions {
  const o = (job.options ?? {}) as Record<string, unknown>;
  const strings = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
  const out: ExportAllJobOptions = {};
  const missionIds = strings(o.missionIds);
  const types = strings(o.types);
  if (missionIds.length) out.missionIds = missionIds;
  if (types.length) out.types = types;
  return out;
}

function narrowed(options: ExportAllJobOptions): boolean {
  return !!(options.missionIds?.length || options.types?.length);
}

/** Content-free report notes describing the narrowing (none for a full export). */
export function exportAllOptionNotes(options: ExportAllJobOptions): string[] {
  const notes: string[] = [];
  if (options.missionIds?.length) {
    const n = options.missionIds.length;
    notes.push(`Only patients in ${n} chosen mission${n === 1 ? "" : "s"}.`);
  }
  if (options.types?.length) notes.push(`Only these types: ${options.types.join(", ")}.`);
  return notes;
}

/**
 * The step for a job's narrowing. Without any it is exactly `createExportAllStep(deps)`, so an
 * export-all job without options writes the same bytes as before. Missions go through the
 * Phase 7 filter (P7-0 `ApiFilter`, no time window); types drop the other sources.
 */
export function createExportAllStepFor(
  options: ExportAllJobOptions,
  deps: ExportAllDeps,
): StepFunction<ExportAllCursor> {
  if (!narrowed(options)) return createExportAllStep(deps);
  const types = options.types;
  const sources = types?.length ? deps.sources.filter((s) => types.includes(s.resourceType)) : deps.sources;
  const filter: ApiFilter | undefined = options.missionIds?.length ? { missionIds: options.missionIds } : undefined;
  const inner = createExportAllStep({ ...deps, sources, filterFor: filter ? () => filter : deps.filterFor });
  const notes = exportAllOptionNotes(options);
  return async (job, ctx) => {
    const result = await inner(job, ctx);
    if (result.done && result.report) {
      result.report = { ...result.report, notes: [...(result.report.notes ?? []), ...notes] };
    }
    return result;
  };
}

/**
 * The export-all step the runner registers (lib/fhir/jobs/api.ts). Database sources and storage
 * are loaded on first use, so importing this module touches neither. A job with narrowing
 * options (Phase 8) gets a step built for them; one without runs the plain step as before.
 */
export const exportAllStep: StepFunction = async (job, ctx) => {
  if (!defaultStep || !defaultDeps) {
    const [{ databaseSources }, storage] = await Promise.all([
      import("./sources"),
      storageServiceAdapter(),
    ]);
    defaultDeps = { sources: databaseSources(), storage };
    defaultStep = createExportAllStep(defaultDeps);
  }
  const options = exportAllOptionsOf(job);
  if (!narrowed(options)) return defaultStep(job, ctx);
  return createExportAllStepFor(options, defaultDeps)(job, ctx);
};
