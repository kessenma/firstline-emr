// lib/fhir/import/steps.ts
//
// The step functions the job runner registers for `import_file` jobs (jobs/api.ts):
//
//   importPlanStep   reads the upload (job.fileKey), maps every resource (iPhone photos are
//                    converted to JPEG first, heic.ts), stages the result as
//                    NDJSON next to the upload (`<fileKey>.plan.ndjson`: staff, then patients,
//                    then visits, then the rest), plans it against the database and parks the job at
//                    awaiting_confirmation with the preview report. One step: the file is read
//                    once, as a stream.
//   importApplyStep  reads the staged plan from the cursor's byte offset and writes it in batches
//                    (one transaction each) until the time budget is used; the cursor carries the
//                    offset and the counts so far. Ends with status done and the final report.
//                    Honours job.options.decisions for possible duplicates (missing = "new").
//   undoImport       removes what the job created and nobody changed since.
//
// Nothing here sends notifications: the runner sends the one summary (D8, F10).

import { createReadStream, createWriteStream, type WriteStream } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { fhirJobs, type FhirJob } from "@/db/schema/dataExchange";
import type { DbOrTx } from "@/lib/clinical/listItems";
import type {
  ImportContext,
  JobCounts,
  JobReport,
  ReportReason,
  StepContext,
  StepFunction,
  StepResult,
} from "../jobs/types";
import { IMPORT_LIMITS } from "../jobs/api";
import { storageService } from "@/lib/storage";
import { applyWrites } from "./apply";
import { patientFileStore } from "./fileStore";
import { stagedFileKey } from "./files";
import { convertHeicAttachments, createHeicConverter } from "./heic";
import { loadFacts } from "./facts";
import { chooseSourceSystem } from "./ids";
import { mapResource, type MappedResource } from "./mapResource";
import { parseImportFile } from "./parse";
import { importedPatientPlacement } from "./patients";
import {
  emptyFacts,
  IMPORT_PHASES,
  ImportPlanner,
  phaseOf,
  writeResourceType,
  type PlannerSnapshot,
} from "./plan";
import {
  getImportStore,
  linesWithOffsets,
  type ImportObjectStore,
} from "./store";
import { undoImportJob, type UndoResult } from "./undo";

/** Cursor of an import job between steps. Content-free. */
export type ImportCursor = {
  stage: "planned" | "applying";
  stagedKey: string;
  stagedBytes: number;
  sourceSystem: string;
  /** Name of the file's single Organization, when it had one (shown for People from OpenEMR). */
  sourceName?: string | null;
  /** Byte offset in the staged plan where the next apply batch starts. */
  offset: number;
  /** Counts so far while applying. */
  snapshot?: PlannerSnapshot | null;
  /** Notes from reading the file (content-free), repeated in the final report. */
  fileNotes?: string[];
};

/** Intents per transaction while applying. */
export const APPLY_BATCH_SIZE = 200;
/** Patient-file bytes per apply batch: a batch is written once it holds this much. */
export const APPLY_BATCH_FILE_BYTES = 32 * 1024 * 1024;
/** Intents per facts query while planning. */
const PLAN_CHUNK = 1000;

type StagedLine =
  | { kind: "header"; sourceSystem: string; resources: number }
  | MappedResource;

export function stagedKeyFor(job: Pick<FhirJob, "id" | "fileKey">): string {
  return job.fileKey
    ? `${job.fileKey}.plan.ndjson`
    : `fhir-import/${job.id}.plan.ndjson`;
}

function decisionsOf(
  options: Record<string, unknown> | null,
): Record<string, "merge" | "new"> {
  const raw = options?.decisions;
  const out: Record<string, "merge" | "new"> = {};
  if (Array.isArray(raw)) {
    for (const d of raw as Array<{
      incomingKey?: unknown;
      decision?: unknown;
    }>) {
      if (
        typeof d?.incomingKey === "string" &&
        (d.decision === "merge" || d.decision === "new")
      ) {
        out[d.incomingKey] = d.decision;
      }
    }
  } else if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (v === "merge" || v === "new") out[k] = v;
    }
  }
  return out;
}

/** Totals for `fhir_jobs.counts`. */
export function countsOf(report: JobReport): JobCounts {
  const counts: JobCounts = {
    new: 0,
    matched: 0,
    possibleDuplicate: 0,
    changedHereKept: 0,
    skipped: 0,
    failed: 0,
  };
  for (const t of Object.values(report.byType)) {
    counts.new += t.new;
    counts.matched += t.matched;
    counts.possibleDuplicate += t.possibleDuplicate;
    counts.changedHereKept += t.changedHereKept;
    counts.skipped += t.skipped.reduce((n, r) => n + r.count, 0);
    counts.failed += t.failed.reduce((n, r) => n + r.count, 0);
  }
  counts.notTaken = Object.values(report.notTaken ?? {}).reduce(
    (n, v) => n + v,
    0,
  );
  return counts;
}

async function write(stream: WriteStream, text: string) {
  if (!stream.write(text)) await once(stream, "drain");
}

async function close(stream: WriteStream) {
  await new Promise<void>((resolve, reject) =>
    stream.end((e?: Error | null) => (e ? reject(e) : resolve())),
  );
}

/** Parse + map + stage + plan. `handle` reads facts only. */
export async function runImportPlan(
  handle: DbOrTx,
  job: FhirJob,
  ctx: StepContext,
  store: ImportObjectStore,
): Promise<StepResult<ImportCursor>> {
  if (!job.fileKey) throw new Error("Import job has no uploaded file");
  const dir = await mkdtemp(join(tmpdir(), "fhir-import-"));
  try {
    const upload = join(dir, "upload");
    await store.download(job.fileKey, upload, IMPORT_LIMITS.maxFileBytes);

    // Map while reading; staff, patients, visits and the rest go to separate files so the plan
    // can be replayed in dependency order whatever order the file had.
    const phases = Array.from({ length: IMPORT_PHASES }, (_, p) => p).map((p) =>
      createWriteStream(join(dir, `phase-${p}.ndjson`)),
    );
    const metaSources = new Set<string>();
    let withoutSource = 0;
    const organizationIds = new Set<string>();
    const organizationNames = new Map<string, string>();
    const mapCtx: ImportContext = {
      serverUrl: ctx.serverUrl,
      now: ctx.now,
      sourceSystem: "urn:pending",
    };
    const heic = createHeicConverter();
    const summary = await parseImportFile(upload, async (resource) => {
      const source = resource.meta?.source?.trim();
      if (source) metaSources.add(source);
      else withoutSource++;
      if (resource.resourceType === "Organization" && resource.id) {
        organizationIds.add(resource.id);
        const name = resource.name?.trim();
        if (name) organizationNames.set(resource.id, name.slice(0, 200));
      }
      // iPhone photos become JPEG before mapping (Q104); one that can't stays and is reported.
      if (resource.resourceType === "DocumentReference") await convertHeicAttachments(resource, heic);
      const mapped = mapResource(resource, mapCtx);
      if (mapped.kind === "file" && mapped.file.data) {
        // The bytes wait next to the upload; the staged plan keeps only their key (files.ts).
        const key = stagedFileKey(job.fileKey!, mapped.externalId);
        const local = join(dir, "staged-file");
        await writeFile(local, Buffer.from(mapped.file.data, "base64"));
        await store.upload(key, local, mapped.file.contentType ?? "application/octet-stream");
        await rm(local, { force: true });
        delete mapped.file.data;
        mapped.file.stagedKey = key;
      }
      await write(phases[phaseOf(mapped)], JSON.stringify(mapped) + "\n");
    });
    for (const s of phases) await close(s);
    await rm(upload, { force: true });

    const options = (job.options ?? {}) as Record<string, unknown>;
    const sourceSystem = chooseSourceSystem(
      typeof options.sourceSystem === "string" ? options.sourceSystem : null,
      metaSources,
      withoutSource,
      organizationIds,
    );
    const sourceName =
      organizationIds.size === 1
        ? (organizationNames.get([...organizationIds][0]) ?? null)
        : null;

    const staged = join(dir, "plan.ndjson");
    const out = createWriteStream(staged);
    await write(
      out,
      JSON.stringify({
        kind: "header",
        sourceSystem,
        resources: summary.resources,
      }) + "\n",
    );
    for (let p = 0; p < IMPORT_PHASES; p++) {
      for await (const chunk of createReadStream(
        join(dir, `phase-${p}.ndjson`),
      ))
        await write(out, chunk.toString("utf8"));
    }
    await close(out);

    const fileNotes: string[] = [];
    if (summary.issueCount) {
      fileNotes.push(
        `Some lines or files couldn't be read as FHIR and were left out. (${summary.issueCount})`,
      );
    }
    const { note: placementNote } = await importedPatientPlacement(
      handle,
      options,
    );

    const planner = new ImportPlanner(emptyFacts(), {
      jobId: job.id,
      sourceSystem,
      mode: "preview",
    });
    let chunk: MappedResource[] = [];
    const flush = async () => {
      if (!chunk.length) return;
      planner.addFacts(await loadFacts(handle, chunk, { sourceSystem }));
      for (const m of chunk) planner.add(m);
      chunk = [];
    };
    let stagedBytes = 0;
    for await (const { line, end } of linesWithOffsets(
      createReadStream(staged),
      0,
    )) {
      stagedBytes = end;
      if (!line.trim()) continue;
      const entry = JSON.parse(line) as StagedLine;
      if (entry.kind === "header") continue;
      // Keep phases apart so patients (and visits) are decided before their records.
      if (chunk.length && phaseOf(chunk[chunk.length - 1]) !== phaseOf(entry))
        await flush();
      chunk.push(entry);
      if (chunk.length >= PLAN_CHUNK) await flush();
    }
    await flush();

    const stagedKey = stagedKeyFor(job);
    await store.upload(stagedKey, staged, "application/x-ndjson");

    const report = planner.report([
      ...fileNotes,
      ...(placementNote ? [placementNote] : []),
    ]);
    report.source = { system: sourceSystem, name: sourceName };
    return {
      cursor: {
        stage: "planned",
        stagedKey,
        stagedBytes,
        sourceSystem,
        sourceName,
        offset: 0,
        fileNotes,
      },
      done: false,
      counts: { resources: summary.resources, ...countsOf(report) },
      nextStatus: "awaiting_confirmation",
      report,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Writes the staged plan in batches from the cursor until the budget is used. */
export async function runImportApply(
  handle: DbOrTx,
  job: FhirJob,
  ctx: StepContext,
  store: ImportObjectStore,
  batchSize: number = APPLY_BATCH_SIZE,
): Promise<StepResult<ImportCursor>> {
  const started = Date.now();
  const prior = (job.cursor ?? null) as ImportCursor | null;
  const cursor: ImportCursor =
    prior?.stage === "applying"
      ? prior
      : {
          stage: "applying",
          stagedKey: prior?.stagedKey ?? stagedKeyFor(job),
          stagedBytes: prior?.stagedBytes ?? 0,
          sourceSystem: prior?.sourceSystem ?? "",
          sourceName: prior?.sourceName ?? null,
          offset: 0,
          snapshot: null,
          fileNotes: prior?.fileNotes ?? [],
        };
  const options = (job.options ?? {}) as Record<string, unknown>;
  const { placement, note: placementNote } = await importedPatientPlacement(
    handle,
    options,
  );
  const extraNotes = [
    ...(cursor.fileNotes ?? []),
    ...(placementNote ? [placementNote] : []),
  ];

  let planner: ImportPlanner | null = null;
  const makePlanner = (sourceSystem: string) =>
    new ImportPlanner(emptyFacts(), {
      jobId: job.id,
      sourceSystem,
      mode: "apply",
      decisions: decisionsOf(options),
    }).restore(cursor.snapshot);
  if (cursor.sourceSystem) planner = makePlanner(cursor.sourceSystem);

  const files = patientFileStore(store, () => storageService.getEnvironmentPrefix());
  let batch: MappedResource[] = [];
  let batchFileBytes = 0;
  let batchEnd = cursor.offset;
  const runBatch = async () => {
    if (!batch.length || !planner) return;
    planner.addFacts(
      await loadFacts(handle, batch, { sourceSystem: cursor.sourceSystem }),
    );
    const writes = batch.flatMap((m) => planner!.add(m));
    const result = await applyWrites(handle, writes, {
      jobId: job.id,
      sourceSystem: cursor.sourceSystem,
      placement,
      files,
    });
    // The batch is committed: the bytes waiting for its files are no longer needed.
    for (const w of writes)
      if (w.op === "create_file" && w.file.stagedKey) await store.remove(w.file.stagedKey).catch(() => undefined);
    for (const f of result.failed) {
      const type = writeResourceType(f.write);
      if (f.write.op === "create_patient" || f.write.op === "link_patient") {
        planner.dropPatient(f.write.externalId);
      }
      if (f.write.op === "create_encounter") planner.dropEncounter(f.write.externalId);
      planner.uncount(type, f.write.op === "link_patient" ? "matched" : "new");
      planner.uncountMerged(f.write);
      planner.failed(type, f.code, f.message);
    }
    batch = [];
    batchFileBytes = 0;
    cursor.offset = batchEnd;
    cursor.snapshot = planner.snapshot();
  };

  let finished = true;
  const stream = await store.readFrom(cursor.stagedKey, cursor.offset);
  for await (const { line, end } of linesWithOffsets(stream, cursor.offset)) {
    if (line.trim()) {
      const entry = JSON.parse(line) as StagedLine;
      if (entry.kind === "header") {
        cursor.sourceSystem = entry.sourceSystem;
        planner ??= makePlanner(entry.sourceSystem);
      } else {
        // A batch never mixes phases: patients and visits are written before what points at them.
        if (batch.length && phaseOf(batch[batch.length - 1]) !== phaseOf(entry))
          await runBatch();
        batch.push(entry);
        if (entry.kind === "file" && entry.file.stagedKey) batchFileBytes += entry.file.size;
      }
    }
    batchEnd = end;
    if (!batch.length) cursor.offset = end;
    if (batch.length >= batchSize || batchFileBytes >= APPLY_BATCH_FILE_BYTES) {
      await runBatch();
      if (Date.now() - started > ctx.budgetMs) {
        finished = false;
        break;
      }
    }
  }
  if (finished) await runBatch();
  if (!planner) throw new Error("Staged import plan has no header");

  const report = planner.report(extraNotes);
  report.source = {
    system: cursor.sourceSystem,
    name: cursor.sourceName ?? null,
  };
  if (!finished) {
    return {
      cursor,
      done: false,
      counts: countsOf(report),
      nextStatus: "applying",
      report,
    };
  }
  await store.remove(cursor.stagedKey).catch(() => undefined);
  return {
    cursor: null,
    done: true,
    counts: countsOf(report),
    nextStatus: "done",
    report,
  };
}

// ── What the runner registers ────────────────────────────────────────────────────────────────

export const importPlanStep: StepFunction = (job, ctx) =>
  runImportPlan(db, job, ctx, getImportStore()) as Promise<StepResult>;

export const importApplyStep: StepFunction = (job, ctx) =>
  runImportApply(db, job, ctx, getImportStore()) as Promise<StepResult>;

/**
 * Removes the rows the import created that haven't been edited since and reports what it kept.
 * The runner sets the job's status to undone and logs the action.
 */
export async function undoImport(
  jobId: string,
): Promise<{ removed: JobCounts; kept: ReportReason[] }> {
  const result: UndoResult = await undoImportJob(db, jobId);
  // The rows are gone; now their files (Q79). Content-free: keys only, never logged.
  if (result.removedFiles.length) {
    const files = patientFileStore(getImportStore(), () => storageService.getEnvironmentPrefix());
    for (const key of result.removedFiles) await files.remove(key);
  }
  const [job] = await db
    .select({ id: fhirJobs.id, fileKey: fhirJobs.fileKey })
    .from(fhirJobs)
    .where(eq(fhirJobs.id, jobId))
    .limit(1);
  if (job)
    await getImportStore()
      .remove(stagedKeyFor(job))
      .catch(() => undefined);
  return { removed: result.removed, kept: result.kept };
}
