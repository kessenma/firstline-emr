// apps/web/lib/storage/encryption/pass.ts
//
// One pass of the background job over Firstline's folders in the bucket: every stored file
// is checked by its first bytes and moved to the current storage key when it is plain or on
// the previous key (convert.ts). The pass keeps its place (the last key done) and its
// counts in a progress record, so a pass that stops midway (a restart, a pause, storage
// gone for a moment) carries on where it stopped. Nothing depends on that record being
// there: without it a pass starts again from the top, and files already on the current key
// cost one small read each.

import { convertFile, recoverPending, JobStopping, PENDING_PREFIX, type ConvertContext, type FileOutcome, type JobKeys } from "./convert";
import type { JobStore, StoredObject } from "./store";

/** Firstline's folders in the bucket (lib/storage/storage-service.ts, getEnvironment). */
export const JOB_PREFIXES = ["dev/", "prod/", "staging/"] as const;

/** How many problem files a pass lists by name (the counts cover all of them). */
export const MAX_PROBLEMS = 25;

export interface PassCounts {
  /** Files looked at. */
  checked: number;
  /** Already on the current key. */
  current: number;
  /** Plain files encrypted by this pass. */
  encrypted: number;
  /** Files moved from the previous key to the current one. */
  rewrapped: number;
  /** Deleted or written by someone else while the job worked on them. */
  skipped: number;
  /** Files that can't be opened with the key they name. */
  damaged: number;
  /** Files on a key this server doesn't have. */
  unknownKey: number;
  /** Files the job couldn't move this time (tried again on the next pass). */
  failed: number;
  /** Of the files left as they are: plain ones, and ones still on the previous key. */
  plainLeft: number;
  previousLeft: number;
  /** Plain bytes encrypted or moved. */
  bytesDone: number;
}

export interface PassProblem {
  key: string;
  kind: "damaged" | "unknown-key" | "failed";
  detail: string;
  at: string;
}

export interface PassRecord {
  id: string;
  /**
   * full: every file; recent: only files written since `since`; check: every file, and files
   * already on the current key are opened whole too (an admin's "check every file again").
   */
  kind: "full" | "recent" | "check";
  since?: string;
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
  /** Why it stopped before the end, when it did. */
  stopped?: "paused" | "storage" | "lock" | "restart" | "shutdown";
  currentFingerprint: string;
  previousFingerprint: string | null;
  /** Files and stored bytes to look at, from the listing at the start. */
  totals: { files: number; bytes: number };
  /** The last key finished, in the folder `prefixIndex` of JOB_PREFIXES. */
  cursor: { prefixIndex: number; after?: string };
  counts: PassCounts;
  problems: PassProblem[];
  pendingRecovered: { removed: number; restored: number; kept: number };
}

export function emptyCounts(): PassCounts {
  return { checked: 0, current: 0, encrypted: 0, rewrapped: 0, skipped: 0, damaged: 0, unknownKey: 0, failed: 0, plainLeft: 0, previousLeft: 0, bytesDone: 0 };
}

export interface PassDeps {
  store: JobStore;
  keys: JobKeys;
  /** Paces reads and gives this run its id. */
  convert: ConvertContext;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  /** Pause after every file (ms). */
  pauseMs: number;
  /** Called with the record as it moves on (saved by the caller, at most every few seconds). */
  save: (record: PassRecord, force: boolean) => Promise<void>;
  /** Checked between files: a reason to stop now, or null. */
  shouldStop: () => Promise<PassRecord["stopped"] | null>;
  log?: (line: string) => void;
}

export function newPass(kind: PassRecord["kind"], deps: Pick<PassDeps, "now" | "convert">, fingerprints: { current: string; previous: string | null }, since?: Date): PassRecord {
  const at = deps.now().toISOString();
  return {
    id: deps.convert.runId,
    kind,
    since: since?.toISOString(),
    startedAt: at,
    updatedAt: at,
    currentFingerprint: fingerprints.current,
    previousFingerprint: fingerprints.previous,
    totals: { files: 0, bytes: 0 },
    cursor: { prefixIndex: 0 },
    counts: emptyCounts(),
    problems: [],
    pendingRecovered: { removed: 0, restored: 0, kept: 0 },
  };
}

function wanted(record: PassRecord, object: StoredObject): boolean {
  if (record.kind !== "recent" || !record.since) return true;
  // Unknown dates are looked at; a few minutes' slack covers clocks that differ.
  return !object.lastModified || object.lastModified.getTime() >= new Date(record.since).getTime() - 5 * 60_000;
}

async function* listAll(store: JobStore, prefix: string, after?: string): AsyncGenerator<StoredObject> {
  let startAfter = after;
  for (;;) {
    const page = await store.listPage(prefix, startAfter);
    for (const object of page.objects) yield object;
    if (!page.more || page.objects.length === 0) return;
    startAfter = page.objects[page.objects.length - 1].key;
  }
}

/** Count what a fresh pass will look at (one listing; no file is read). */
export async function countTotals(store: JobStore, record: PassRecord): Promise<{ files: number; bytes: number }> {
  let files = 0;
  let bytes = 0;
  for (const prefix of JOB_PREFIXES) {
    for await (const object of listAll(store, prefix)) {
      if (!wanted(record, object)) continue;
      files += 1;
      bytes += object.size;
    }
  }
  return { files, bytes };
}

function note(record: PassRecord, problem: Omit<PassProblem, "at">, now: Date): void {
  if (record.problems.length < MAX_PROBLEMS) record.problems.push({ ...problem, at: now.toISOString() });
}

export function countOutcome(record: PassRecord, key: string, outcome: FileOutcome, now: Date): void {
  const c = record.counts;
  c.checked += 1;
  switch (outcome.kind) {
    case "current":
      c.current += 1;
      break;
    case "encrypted":
      c.encrypted += 1;
      c.bytesDone += outcome.plainBytes;
      break;
    case "rewrapped":
      c.rewrapped += 1;
      c.bytesDone += outcome.plainBytes;
      break;
    case "skipped":
      c.skipped += 1;
      break;
    case "damaged":
      c.damaged += 1;
      if (outcome.onPrevious) c.previousLeft += 1;
      note(record, { key, kind: "damaged", detail: outcome.detail }, now);
      break;
    case "unknown-key":
      c.unknownKey += 1;
      note(record, { key, kind: "unknown-key", detail: `encrypted with a key this server doesn't have (fingerprint ${outcome.fingerprint})` }, now);
      break;
    case "failed":
      c.failed += 1;
      if (outcome.plain) c.plainLeft += 1;
      if (outcome.onPrevious) c.previousLeft += 1;
      note(record, { key, kind: "failed", detail: outcome.keptCopy ? `${outcome.detail} (${outcome.keptCopy})` : outcome.detail }, now);
      break;
  }
}

/** Storage errors in a row after which the pass stops and waits (storage is likely down). */
const STORAGE_ERRORS_IN_A_ROW = 5;

/**
 * Run (or carry on) a pass. Returns the record: `finishedAt` set when it reached the end,
 * `stopped` when it stopped early (it carries on from its cursor next time).
 */
export async function runPass(record: PassRecord, deps: PassDeps): Promise<PassRecord> {
  const log = deps.log ?? (() => {});
  record.stopped = undefined;

  // Pending copies left by a run that stopped midway (every run starts by looking).
  {
    for await (const object of listAll(deps.store, PENDING_PREFIX)) {
      try {
        const outcome = await recoverPending(deps.store, object.key, deps.keys, deps.convert);
        record.pendingRecovered[outcome] += 1;
        if (outcome !== "removed") log(`[storage-job] pending copy ${object.key}: ${outcome}`);
      } catch (error) {
        if (error instanceof JobStopping) {
          record.stopped = "shutdown";
          return record;
        }
        record.pendingRecovered.kept += 1;
        log(`[storage-job] pending copy ${object.key} kept: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (record.totals.files === 0) record.totals = await countTotals(deps.store, record);
    await deps.save(record, true);
  }

  let errorsInARow = 0;
  for (let p = record.cursor.prefixIndex; p < JOB_PREFIXES.length; p++) {
    const after = p === record.cursor.prefixIndex ? record.cursor.after : undefined;
    for await (const object of listAll(deps.store, JOB_PREFIXES[p], after)) {
      const stop = await deps.shouldStop();
      if (stop) {
        record.stopped = stop;
        record.updatedAt = deps.now().toISOString();
        await deps.save(record, true);
        return record;
      }
      if (wanted(record, object)) {
        let outcome: FileOutcome;
        try {
          outcome = await convertFile(deps.store, object.key, deps.convert);
          errorsInARow = 0;
        } catch (error) {
          if (error instanceof JobStopping) {
            // Carry on with this file after the restart: the cursor stays before it.
            record.stopped = "shutdown";
            record.updatedAt = deps.now().toISOString();
            await deps.save(record, true);
            return record;
          }
          errorsInARow += 1;
          const detail = error instanceof Error ? error.message : String(error);
          log(`[storage-job] ${object.key}: ${detail}`);
          if (errorsInARow >= STORAGE_ERRORS_IN_A_ROW) {
            record.stopped = "storage";
            record.updatedAt = deps.now().toISOString();
            await deps.save(record, true);
            return record;
          }
          outcome = { kind: "failed", detail: `storage error: ${detail}`, plain: false, onPrevious: false };
        }
        countOutcome(record, object.key, outcome, deps.now());
        if (outcome.kind === "encrypted" || outcome.kind === "rewrapped") log(`[storage-job] ${outcome.kind} ${object.key}`);
        if (outcome.kind === "damaged" || outcome.kind === "unknown-key" || outcome.kind === "failed") {
          log(`[storage-job] ${outcome.kind} ${object.key}${"detail" in outcome ? `: ${outcome.detail}` : ""}`);
        }
        await deps.sleep(deps.pauseMs);
      }
      record.cursor = { prefixIndex: p, after: object.key };
      record.updatedAt = deps.now().toISOString();
      await deps.save(record, false);
    }
    record.cursor = { prefixIndex: p + 1 };
  }
  record.finishedAt = deps.now().toISOString();
  record.updatedAt = record.finishedAt;
  await deps.save(record, true);
  return record;
}
