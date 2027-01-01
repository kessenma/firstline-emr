// apps/web/lib/storage/encryption/status.ts
//
// What Server Setup shows about stored-file encryption: the current key's fingerprint, the
// previous key's during a rotation, and the background job's progress (runner.ts). Counts
// and file paths only (paths hold record ids, never names); never a key or a hint of one.

import {
  previousStorageKeyState,
  storageKeyState,
  type PreviousStorageKeyState,
  type StorageKeyState,
} from "../storageKey";
import type { PassCounts, PassProblem, PassRecord } from "./pass";
import type { ControlRecord, ProgressRecord } from "./state";

export interface PassSummary {
  kind: PassRecord["kind"];
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
  stopped?: PassRecord["stopped"];
  totals: PassRecord["totals"];
  counts: PassCounts;
  problems: PassProblem[];
  /** Copies of files the job kept because the file didn't check out (see the problems). */
  pendingKept: number;
}

export type JobState = "waiting" | "not-started" | "running" | "paused" | "interrupted" | "done" | "attention";

export interface EncryptionStatus {
  current: { state: StorageKeyState["state"]; fingerprint?: string; source?: "setting" | "file"; problem?: string };
  previous: { state: PreviousStorageKeyState["state"]; fingerprint?: string; problem?: string };
  job: {
    state: JobState;
    /** Why the job can't work, when state is "waiting". */
    waiting?: string;
    paused: boolean;
    /** Megabytes a second the job may read; 0 = no limit. */
    mbPerSecond: number;
    pass: PassSummary | null;
    lastComplete: PassSummary | null;
    /** A rotation is finished: no file is left on the previous key. */
    previousKeyCanGo: boolean;
  };
}

/** A pass not saved for this long has no container working on it (it carries on later). */
export const INTERRUPTED_AFTER_MS = 3 * 60_000;

function summary(r: PassRecord | null): PassSummary | null {
  if (!r) return null;
  return {
    kind: r.kind,
    startedAt: r.startedAt,
    updatedAt: r.updatedAt,
    finishedAt: r.finishedAt,
    stopped: r.stopped,
    totals: r.totals,
    counts: r.counts,
    problems: r.problems,
    pendingKept: r.pendingRecovered?.kept ?? 0,
  };
}

/** Files a finished pass left as they are, for any reason. */
export function leftOver(c: PassCounts): number {
  return c.plainLeft + c.previousLeft + c.failed + c.damaged + c.unknownKey;
}

export function buildEncryptionStatus(input: {
  current: StorageKeyState;
  previous: PreviousStorageKeyState;
  progress: ProgressRecord | null;
  control: ControlRecord | null;
  waiting: string | null;
  mbPerSecond: number;
  now: Date;
}): EncryptionStatus {
  const { current, previous, progress, control, now } = input;
  const pass = progress?.pass && !progress.pass.finishedAt ? progress.pass : null;
  const last = progress?.lastComplete ?? null;
  const paused = !!control?.paused;

  let state: JobState;
  let waiting: string | undefined;
  if (current.state !== "set") {
    state = "waiting";
    waiting = "it starts once the server has its storage key";
  } else if (input.waiting) {
    state = "waiting";
    waiting = input.waiting;
  } else if (paused) {
    state = "paused";
  } else if (pass) {
    state = now.getTime() - new Date(pass.updatedAt).getTime() > INTERRUPTED_AFTER_MS ? "interrupted" : "running";
  } else if (last) {
    state = leftOver(last.counts) === 0 ? "done" : "attention";
  } else {
    state = "not-started";
  }

  const previousKeyCanGo =
    current.state === "set" &&
    previous.state === "set" &&
    !pass &&
    !!last &&
    last.currentFingerprint === current.fingerprint &&
    last.previousFingerprint === previous.fingerprint &&
    last.counts.previousLeft === 0 &&
    last.counts.failed === 0;

  return {
    current:
      current.state === "set"
        ? { state: "set", fingerprint: current.fingerprint, source: current.source }
        : current.state === "invalid"
          ? { state: "invalid", problem: current.problem }
          : { state: "missing" },
    previous:
      previous.state === "set" || previous.state === "same"
        ? { state: previous.state, fingerprint: previous.fingerprint }
        : previous.state === "invalid"
          ? { state: "invalid", problem: previous.problem }
          : { state: "missing" },
    job: {
      state,
      waiting,
      paused,
      mbPerSecond: input.mbPerSecond,
      pass: summary(pass),
      lastComplete: summary(last),
      previousKeyCanGo,
    },
  };
}

/** The status as this server sees it now (reads the job's two records from storage). */
export async function loadEncryptionStatus(): Promise<EncryptionStatus> {
  const [{ jobKeys, jobProcessState, jobMegabytesPerSecond }, { S3JobStore }, { readControl, readProgress }, { validateS3Config }] =
    await Promise.all([import("./runner"), import("./s3Store"), import("./state"), import("@/utils/s3-config")]);
  const found = jobKeys();
  let progress: ProgressRecord | null = null;
  let control: ControlRecord | null = null;
  let waiting = jobProcessState.waiting;
  if ("keys" in found && validateS3Config()) {
    const store = new S3JobStore();
    try {
      [progress, control] = await Promise.all([readProgress(store, found.keys), readControl(store, found.keys)]);
    } catch {
      waiting = waiting ?? "file storage can't be reached";
    }
  } else if ("waiting" in found) {
    waiting = found.waiting;
  }
  return buildEncryptionStatus({
    current: storageKeyState(),
    previous: previousStorageKeyState(),
    progress,
    control,
    waiting,
    mbPerSecond: jobMegabytesPerSecond(),
    now: new Date(),
  });
}
