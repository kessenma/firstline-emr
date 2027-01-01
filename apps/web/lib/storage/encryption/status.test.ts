// apps/web/lib/storage/encryption/status.test.ts
//
// What Server Setup says about the background job: waiting for a key, running, stopped
// midway, paused, done, files that need a look, and when the previous key can go. Keys are
// made when the test runs.

import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import { readPreviousStorageKey, readStorageKey } from "../storageKey";
import { emptyCounts, type PassRecord } from "./pass";
import { buildEncryptionStatus, INTERRUPTED_AFTER_MS } from "./status";

const setting = () => crypto.randomBytes(32).toString("hex");

function pass(over: Partial<PassRecord>): PassRecord {
  return {
    id: "r",
    kind: "full",
    startedAt: "2026-12-27T10:00:00.000Z",
    updatedAt: "2026-12-27T10:05:00.000Z",
    currentFingerprint: "",
    previousFingerprint: null,
    totals: { files: 10, bytes: 1000 },
    cursor: { prefixIndex: 0 },
    counts: emptyCounts(),
    problems: [],
    pendingRecovered: { removed: 0, restored: 0, kept: 0 },
    ...over,
  };
}

describe("Server Setup: stored file encryption", () => {
  const currentValue = setting();
  const previousValue = setting();
  const current = readStorageKey({ FIRSTLINE_STORAGE_KEY: currentValue });
  const previous = readPreviousStorageKey(previousValue, current);
  if (current.state !== "set" || previous.state !== "set") throw new Error("keys");
  const base = { current, previous: { state: "missing" as const }, control: null, waiting: null, mbPerSecond: 8 };
  const now = new Date("2026-12-27T10:06:00.000Z");

  test("fingerprints only, never a key", () => {
    const status = buildEncryptionStatus({ ...base, previous, progress: null, now });
    const text = JSON.stringify(status);
    expect(status.current.fingerprint).toBe(current.fingerprint);
    expect(status.previous.fingerprint).toBe(previous.fingerprint);
    for (const value of [currentValue, previousValue]) {
      expect(text).not.toContain(value.slice(0, 12));
      expect(text).not.toContain(value.slice(-12));
    }
  });

  test("no key: waiting; nothing yet: not started; a pass under way: running, then stopped midway", () => {
    expect(buildEncryptionStatus({ ...base, current: { state: "missing" }, progress: null, now }).job.state).toBe("waiting");
    expect(buildEncryptionStatus({ ...base, progress: null, now }).job.state).toBe("not-started");
    const running = { version: 1 as const, pass: pass({ currentFingerprint: current.fingerprint }), lastComplete: null };
    expect(buildEncryptionStatus({ ...base, progress: running, now }).job.state).toBe("running");
    const later = new Date(new Date(running.pass.updatedAt).getTime() + INTERRUPTED_AFTER_MS + 1000);
    expect(buildEncryptionStatus({ ...base, progress: running, now: later }).job.state).toBe("interrupted");
    expect(buildEncryptionStatus({ ...base, progress: running, control: { version: 1, paused: true }, now }).job.state).toBe("paused");
  });

  test("done when a finished pass left nothing; a look needed otherwise", () => {
    const done = pass({ finishedAt: "2026-12-27T10:05:00.000Z", currentFingerprint: current.fingerprint, counts: { ...emptyCounts(), checked: 10, encrypted: 10 } });
    expect(buildEncryptionStatus({ ...base, progress: { version: 1, pass: null, lastComplete: done }, now }).job.state).toBe("done");
    const left = pass({ ...done, counts: { ...done.counts, damaged: 1 } });
    expect(buildEncryptionStatus({ ...base, progress: { version: 1, pass: null, lastComplete: left }, now }).job.state).toBe("attention");
  });

  test("the previous key can go only after a finished pass under both keys left no file on it", () => {
    const finished = pass({
      finishedAt: "2026-12-27T10:05:00.000Z",
      currentFingerprint: current.fingerprint,
      previousFingerprint: previous.fingerprint,
      counts: { ...emptyCounts(), checked: 10, rewrapped: 10 },
    });
    const ok = buildEncryptionStatus({ ...base, previous, progress: { version: 1, pass: null, lastComplete: finished }, now });
    expect(ok.job.previousKeyCanGo).toBe(true);
    const leftOnPrevious = pass({ ...finished, counts: { ...finished.counts, previousLeft: 1, damaged: 1 } });
    expect(buildEncryptionStatus({ ...base, previous, progress: { version: 1, pass: null, lastComplete: leftOnPrevious }, now }).job.previousKeyCanGo).toBe(false);
    const beforeRotation = pass({ ...finished, previousFingerprint: null });
    expect(buildEncryptionStatus({ ...base, previous, progress: { version: 1, pass: null, lastComplete: beforeRotation }, now }).job.previousKeyCanGo).toBe(false);
    const underWay = { version: 1 as const, pass: pass({ currentFingerprint: current.fingerprint, previousFingerprint: previous.fingerprint }), lastComplete: finished };
    expect(buildEncryptionStatus({ ...base, previous, progress: underWay, now }).job.previousKeyCanGo).toBe(false);
  });
});
