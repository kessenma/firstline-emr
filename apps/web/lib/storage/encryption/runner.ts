// apps/web/lib/storage/encryption/runner.ts
//
// Starts and schedules the background job that encrypts files stored before encryption
// arrived and moves files to a new key after a rotation (plan D6, D8). Started once per web
// server process by instrumentation.ts, like the chart sync sweep. Every container starts
// it; only the one holding the lock (lock.ts) works, the others check back later.
//
// When it works:
//   - a minute after the server starts, then every minute it looks whether work is due;
//   - a pass that stopped midway carries on from where it stopped;
//   - a full pass when none has reached the end yet, when the keys changed since the last
//     one (a rotation), when an admin asks for one, or an hour after one that left files
//     it couldn't move;
//   - every six hours, a short pass over the files written since the last one (files a
//     telegram-bots container still on the previous key stored, a restored folder).
// It never runs on a demo server, without a usable storage key, or while paused.
//
// Pace: one file at a time, a short pause after each, and reads limited to
// FIRSTLINE_STORAGE_JOB_MB_PER_SECOND megabytes a second (8 when empty; 0 = no limit).

import crypto from "node:crypto";
import { validateS3Config } from "@/utils/s3-config";
import { previousStorageKeyState, storageKeyState, unknownStorageKeysSeen } from "../storageKey";
import type { ConvertContext, JobKeys } from "./convert";
import { JobStopping } from "./convert";
import { tryJobLock, type JobLock } from "./lock";
import { newPass, runPass, type PassRecord } from "./pass";
import { readControl, readProgress, writeProgress, type ControlRecord, type ProgressRecord } from "./state";
import type { JobStore } from "./store";

export const FIRST_DELAY_MS = 60_000;
export const IDLE_CHECK_MS = 60_000;
export const LOCK_RETRY_MS = 2 * 60_000;
export const RECENT_PASS_EVERY_MS = 6 * 60 * 60_000;
export const RETRY_FAILED_AFTER_MS = 60 * 60_000;
export const PAUSE_BETWEEN_FILES_MS = 100;
export const DEFAULT_MB_PER_SECOND = 8;
const SAVE_EVERY_MS = 5_000;
const STOP_CHECK_EVERY_MS = 15_000;

/** Megabytes a second the job may read; 0 means no limit. */
export function jobMegabytesPerSecond(raw: string | undefined = process.env.FIRSTLINE_STORAGE_JOB_MB_PER_SECOND): number {
  const value = (raw ?? "").trim();
  if (value === "") return DEFAULT_MB_PER_SECOND;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_MB_PER_SECOND;
}

/** Waits so that reads stay under `bytesPerSecond` on average (none when 0). */
export function makePacer(
  bytesPerSecond: number,
  now: () => number = () => Date.now(),
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): (bytes: number) => Promise<void> {
  let start = now();
  let used = 0;
  return async (bytes: number) => {
    if (!bytesPerSecond) return;
    used += bytes;
    const wait = start + (used / bytesPerSecond) * 1000 - now();
    if (wait > 0) await sleep(wait);
    // After an idle spell, don't let the saved-up time turn into a burst.
    else if (wait < -2000) {
      start = now();
      used = 0;
    }
  };
}

/** The keys the job works with, or why it can't work. */
export function jobKeys(): { keys: JobKeys } | { waiting: string } {
  const current = storageKeyState();
  if (current.state !== "set") return { waiting: "no usable storage key (FIRSTLINE_STORAGE_KEY)" };
  // The same rule as new uploads (storageKey.ts, requireStorageKey): files on a key this
  // process doesn't have mean the key set is not the one they were made with.
  if (unknownStorageKeysSeen().length > 0) return { waiting: "stored files were made with another key" };
  const previous = previousStorageKeyState();
  return { keys: { current: current.key, previous: previous.state === "set" ? previous.key : null } };
}

export function fingerprintsOf(): { current: string; previous: string | null } | null {
  const current = storageKeyState();
  if (current.state !== "set") return null;
  const previous = previousStorageKeyState();
  return { current: current.fingerprint, previous: previous.state === "set" ? previous.fingerprint : null };
}

export type Next =
  | { action: "resume"; record: PassRecord }
  | { action: "full" }
  | { action: "check" }
  | { action: "recent"; since: Date }
  | { action: "wait" };

/** What is due now, from the two records (pure; tested in runner.test.ts). */
export function decideNext(
  progress: ProgressRecord,
  control: ControlRecord,
  fingerprints: { current: string; previous: string | null },
  now: Date,
): Next {
  if (control.paused) return { action: "wait" };
  const same = (r: PassRecord) => r.currentFingerprint === fingerprints.current && r.previousFingerprint === fingerprints.previous;
  const requested = control.runRequestedAt ? new Date(control.runRequestedAt).getTime() : 0;
  const pass = progress.pass;
  if (pass && !pass.finishedAt && same(pass)) {
    // An admin's "check every file again" restarts a running pass from the top.
    if (requested > new Date(pass.startedAt).getTime()) return { action: "check" };
    return { action: "resume", record: pass };
  }
  const last = progress.lastComplete;
  if (!last || !same(last)) return { action: "full" };
  if (requested > new Date(last.startedAt).getTime()) return { action: "check" };
  const since = now.getTime() - new Date(last.finishedAt ?? last.updatedAt).getTime();
  if (last.counts.failed > 0 && since >= RETRY_FAILED_AFTER_MS) return { action: "full" };
  if (since >= RECENT_PASS_EVERY_MS) return { action: "recent", since: new Date(last.startedAt) };
  return { action: "wait" };
}

/** What this process knows that the records don't (Server Setup shows it). */
export const jobProcessState: { waiting: string | null; runningHere: boolean; lastError: string | null } = {
  waiting: null,
  runningHere: false,
  lastError: null,
};

export interface TickDeps {
  store: JobStore;
  lock: () => Promise<JobLock | null>;
  isDemo: () => Promise<boolean>;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  log: (line: string) => void;
  mbPerSecond: number;
  pauseMs: number;
  /** True once the server is shutting down: the job stops at once and carries on after the restart. */
  stopping?: () => boolean;
}

/**
 * One look: does work if any is due and this process gets the lock. Returns how long to
 * wait before the next look.
 */
export async function tick(deps: TickDeps): Promise<number> {
  if (await deps.isDemo()) {
    jobProcessState.waiting = "a demo server stores no files";
    return RECENT_PASS_EVERY_MS;
  }
  if (!validateS3Config()) {
    jobProcessState.waiting = "file storage settings are missing";
    return 10 * IDLE_CHECK_MS;
  }
  const found = jobKeys();
  const fingerprints = fingerprintsOf();
  if ("waiting" in found || !fingerprints) {
    jobProcessState.waiting = "waiting" in found ? found.waiting : "no usable storage key";
    return 5 * IDLE_CHECK_MS;
  }
  jobProcessState.waiting = null;
  const { keys } = found;

  const [progress, control] = await Promise.all([readProgress(deps.store, keys), readControl(deps.store, keys)]);
  const next = decideNext(progress, control, fingerprints, deps.now());
  if (next.action === "wait") return IDLE_CHECK_MS;

  const lock = await deps.lock();
  if (!lock) return LOCK_RETRY_MS;
  jobProcessState.runningHere = true;
  try {
    // Read again under the lock: another container may have moved on meanwhile.
    const fresh = await readProgress(deps.store, keys);
    const again = decideNext(fresh, await readControl(deps.store, keys), fingerprints, deps.now());
    if (again.action === "wait") return IDLE_CHECK_MS;

    const runId = crypto.randomBytes(6).toString("hex");
    const pacer = makePacer(deps.mbPerSecond * 1024 * 1024, () => deps.now().getTime(), deps.sleep);
    const convert: ConvertContext = {
      keys,
      runId,
      // Checked before every chunk read, so a shutdown stops the job within a moment.
      pace: async (bytes: number) => {
        if (deps.stopping?.()) throw new JobStopping();
        await pacer(bytes);
      },
    };
    let record: PassRecord;
    if (again.action === "resume") {
      record = again.record;
      convert.verify = record.kind === "check";
      deps.log(`[storage-job] carrying on with pass ${record.id} after ${record.counts.checked} files`);
    } else {
      record = newPass(again.action, { now: deps.now, convert }, fingerprints, again.action === "recent" ? again.since : undefined);
      convert.verify = again.action === "check";
      deps.log(`[storage-job] starting a ${again.action} pass (${record.id})`);
    }
    // A resumed pass keeps its record (and id); new pending copies use this run's id.
    let state: ProgressRecord = { ...fresh, pass: record };
    let savedAt = 0;
    let checkedAt = 0;
    const save = async (r: PassRecord, force: boolean) => {
      const at = deps.now().getTime();
      if (!force && at - savedAt < SAVE_EVERY_MS) return;
      savedAt = at;
      state = { ...state, pass: r };
      await writeProgress(deps.store, state, keys).catch((e) => deps.log(`[storage-job] progress not saved: ${e instanceof Error ? e.message : e}`));
    };
    const shouldStop = async (): Promise<PassRecord["stopped"] | null> => {
      if (deps.stopping?.()) return "shutdown";
      const at = deps.now().getTime();
      if (at - checkedAt < STOP_CHECK_EVERY_MS) return null;
      checkedAt = at;
      if (!(await lock.held())) return "lock";
      const c = await readControl(deps.store, keys);
      if (c.paused) return "paused";
      if (c.runRequestedAt && new Date(c.runRequestedAt).getTime() > new Date(record.startedAt).getTime()) return "restart";
      return null;
    };
    const done = await runPass(record, {
      store: deps.store,
      keys,
      convert,
      now: deps.now,
      sleep: deps.sleep,
      pauseMs: deps.pauseMs,
      save,
      shouldStop,
      log: deps.log,
    });
    if (done.finishedAt) {
      state = { version: 1, pass: null, lastComplete: done };
      await writeProgress(deps.store, state, keys);
      const c = done.counts;
      deps.log(
        `[storage-job] pass ${done.id} done: ${c.checked} files checked, ${c.encrypted} encrypted, ${c.rewrapped} moved to the current key, ` +
          `${c.current} already on it, ${c.failed} not moved, ${c.damaged} damaged, ${c.unknownKey} on an unknown key`,
      );
    } else {
      deps.log(`[storage-job] pass ${done.id} stopped (${done.stopped}) after ${done.counts.checked} files; it carries on later`);
    }
    jobProcessState.lastError = null;
    return done.stopped === "storage" ? 5 * IDLE_CHECK_MS : IDLE_CHECK_MS;
  } finally {
    jobProcessState.runningHere = false;
    await lock.release();
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;
let busy = false;
let stopping = false;

/** The real bucket, loaded on first use (keeps the S3 client out of this module's imports). */
function lazyStore(): JobStore {
  let store: Promise<JobStore> | null = null;
  const get = () => (store ??= import("./s3Store").then(({ S3JobStore }) => new S3JobStore()));
  return {
    listPage: async (...a) => (await get()).listPage(...a),
    head: async (...a) => (await get()).head(...a),
    read: async (...a) => (await get()).read(...a),
    write: async (...a) => (await get()).write(...a),
    remove: async (...a) => (await get()).remove(...a),
  };
}

/** Start the job's schedule (once per server process; instrumentation.ts). */
export function startStorageEncryptionJob(firstDelayMs: number = FIRST_DELAY_MS): void {
  if (timer || busy) return;
  // A container being stopped gets SIGTERM: the server stops taking requests and the
  // process ends once nothing is left running. Stop the job at once too, instead of
  // keeping the process alive to the end of the file (it carries on after the restart).
  const stop = () => {
    if (stopping) return;
    stopping = true;
    if (timer) clearTimeout(timer);
    timer = null;
    if (busy) console.log("[storage-job] stopping: the server is shutting down; it carries on after the restart");
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  const deps: TickDeps = {
    store: lazyStore(),
    lock: () => tryJobLock(),
    isDemo: async () => (await import("@/lib/demo/config")).isDemo(),
    now: () => new Date(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    log: (line) => console.log(line),
    mbPerSecond: jobMegabytesPerSecond(),
    pauseMs: PAUSE_BETWEEN_FILES_MS,
    stopping: () => stopping,
  };
  const schedule = (ms: number) => {
    if (stopping) return;
    timer = setTimeout(async () => {
      timer = null;
      busy = true;
      let wait = IDLE_CHECK_MS;
      try {
        wait = await tick(deps);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (jobProcessState.lastError !== message) console.error(`[storage-job] ${message}`);
        jobProcessState.lastError = message;
        wait = 5 * IDLE_CHECK_MS;
      } finally {
        busy = false;
      }
      schedule(wait);
    }, ms);
    // Never keep a process alive just for this.
    timer.unref?.();
  };
  schedule(firstDelayMs);
}
