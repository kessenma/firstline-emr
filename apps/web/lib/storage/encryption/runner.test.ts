// apps/web/lib/storage/encryption/runner.test.ts
//
// When the background job works: carrying on a stopped pass, a full pass after a key
// change or an admin's request, short passes every six hours, nothing while paused, on a
// demo or without the lock; its pace; and the admin's controls. Keys are made when the
// test runs.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import { HEADER_BYTES, isSealedStart, sealBuffer, wrappingKeyId } from "../fileCrypto";
import { storageKeyState } from "../storageKey";
import { applyJobAction, parseJobAction } from "./control";
import type { JobLock } from "./lock";
import { MemoryStore } from "./memoryStore";
import { emptyCounts, type PassRecord } from "./pass";
import {
  DEFAULT_MB_PER_SECOND,
  IDLE_CHECK_MS,
  LOCK_RETRY_MS,
  RECENT_PASS_EVERY_MS,
  RETRY_FAILED_AFTER_MS,
  decideNext,
  jobKeys,
  jobMegabytesPerSecond,
  makePacer,
  tick,
  type TickDeps,
} from "./runner";
import { EMPTY_CONTROL, readControl, readProgress, writeControl, type ProgressRecord } from "./state";

const fp = { current: "c1", previous: null };

function record(over: Partial<PassRecord> = {}): PassRecord {
  const at = new Date("2026-12-27T10:00:00Z").toISOString();
  return {
    id: "r1",
    kind: "full",
    startedAt: at,
    updatedAt: at,
    currentFingerprint: "c1",
    previousFingerprint: null,
    totals: { files: 0, bytes: 0 },
    cursor: { prefixIndex: 0 },
    counts: emptyCounts(),
    problems: [],
    pendingRecovered: { removed: 0, restored: 0, kept: 0 },
    ...over,
  };
}

describe("what is due", () => {
  const now = new Date("2026-12-27T12:00:00Z");
  const done = record({ finishedAt: "2026-12-27T11:00:00Z" });

  test("nothing yet: a full pass; a stopped pass: carry on", () => {
    expect(decideNext({ version: 1, pass: null, lastComplete: null }, EMPTY_CONTROL, fp, now)).toEqual({ action: "full" });
    const stopped = record({ stopped: "lock", cursor: { prefixIndex: 1, after: "prod/a" } });
    expect(decideNext({ version: 1, pass: stopped, lastComplete: null }, EMPTY_CONTROL, fp, now)).toEqual({ action: "resume", record: stopped });
  });

  test("paused: nothing, even with a pass under way", () => {
    expect(decideNext({ version: 1, pass: record(), lastComplete: null }, { version: 1, paused: true }, fp, now)).toEqual({ action: "wait" });
  });

  test("a key change (a rotation) starts a full pass, even over a stopped one", () => {
    const rotated = { current: "c2", previous: "c1" };
    expect(decideNext({ version: 1, pass: null, lastComplete: done }, EMPTY_CONTROL, rotated, now)).toEqual({ action: "full" });
    expect(decideNext({ version: 1, pass: record(), lastComplete: done }, EMPTY_CONTROL, rotated, now)).toEqual({ action: "full" });
  });

  test("an admin's request starts a pass that opens every file whole", () => {
    const control = { version: 1 as const, paused: false, runRequestedAt: "2026-12-27T11:30:00Z" };
    expect(decideNext({ version: 1, pass: null, lastComplete: done }, control, fp, now)).toEqual({ action: "check" });
    expect(decideNext({ version: 1, pass: record(), lastComplete: null }, control, fp, now)).toEqual({ action: "check" });
  });

  test("after a finished pass: wait, then a short pass after six hours, a full one an hour after files were left", () => {
    expect(decideNext({ version: 1, pass: null, lastComplete: done }, EMPTY_CONTROL, fp, now)).toEqual({ action: "wait" });
    const later = new Date(new Date(done.finishedAt!).getTime() + RECENT_PASS_EVERY_MS);
    expect(decideNext({ version: 1, pass: null, lastComplete: done }, EMPTY_CONTROL, fp, later)).toEqual({
      action: "recent",
      since: new Date(done.startedAt),
    });
    const left = record({ finishedAt: done.finishedAt, counts: { ...emptyCounts(), failed: 2 } });
    const hourLater = new Date(new Date(done.finishedAt!).getTime() + RETRY_FAILED_AFTER_MS);
    expect(decideNext({ version: 1, pass: null, lastComplete: left }, EMPTY_CONTROL, fp, hourLater)).toEqual({ action: "full" });
  });
});

describe("pace", () => {
  test("the setting: empty is the default, 0 is no limit, junk is the default", () => {
    expect(jobMegabytesPerSecond("")).toBe(DEFAULT_MB_PER_SECOND);
    expect(jobMegabytesPerSecond(undefined)).toBe(DEFAULT_MB_PER_SECOND);
    expect(jobMegabytesPerSecond("0")).toBe(0);
    expect(jobMegabytesPerSecond("2.5")).toBe(2.5);
    expect(jobMegabytesPerSecond("fast")).toBe(DEFAULT_MB_PER_SECOND);
    expect(jobMegabytesPerSecond("-1")).toBe(DEFAULT_MB_PER_SECOND);
  });

  test("reads are held to the rate; no limit waits never", async () => {
    let clock = 0;
    const waits: number[] = [];
    const pace = makePacer(1000, () => clock, async (ms) => {
      waits.push(ms);
      clock += ms;
    });
    for (let i = 0; i < 10; i++) await pace(500);
    expect(clock).toBe(5000);
    const free = makePacer(0, () => 0, async () => {
      throw new Error("should not wait");
    });
    await free(1e9);
  });
});

describe("admin controls", () => {
  test("only the three actions are accepted", () => {
    expect(parseJobAction({ action: "pause" })).toBe("pause");
    expect(parseJobAction({ action: "resume" })).toBe("resume");
    expect(parseJobAction({ action: "run" })).toBe("run");
    expect(parseJobAction({ action: "delete" })).toBeNull();
    expect(parseJobAction(null)).toBeNull();
  });

  test("pause, carry on, and check again (which also carries on)", () => {
    const now = new Date("2026-12-27T12:00:00Z");
    const paused = applyJobAction(EMPTY_CONTROL, "pause", now);
    expect(paused.paused).toBe(true);
    expect(applyJobAction(paused, "resume", now).paused).toBe(false);
    const run = applyJobAction(paused, "run", now);
    expect(run).toMatchObject({ paused: false, runRequestedAt: now.toISOString() });
  });
});

describe("one look of the scheduler", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.FIRSTLINE_STORAGE_KEY = crypto.randomBytes(32).toString("hex");
    delete process.env.FIRSTLINE_STORAGE_KEY_FILE;
    delete process.env.FIRSTLINE_STORAGE_KEY_PREVIOUS;
    process.env.OBJECT_STORAGE_ENDPOINT = "http://127.0.0.1:9";
    process.env.OBJECT_STORAGE_KEY = "fake";
    process.env.OBJECT_STORAGE_SECRET = "fake";
    process.env.OBJECT_STORAGE_BUCKET = "fake";
  });
  afterEach(() => {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  });

  function fakeLock(held = { value: false }): () => Promise<JobLock | null> {
    return async () => {
      if (held.value) return null;
      held.value = true;
      return {
        held: async () => true,
        release: async () => {
          held.value = false;
        },
      };
    };
  }

  function deps(store: MemoryStore, over: Partial<TickDeps> = {}): TickDeps {
    return {
      store,
      lock: fakeLock(),
      isDemo: async () => false,
      now: () => new Date(),
      sleep: async () => {},
      log: () => {},
      mbPerSecond: 0,
      pauseMs: 0,
      ...over,
    };
  }

  test("a first look encrypts every plain file and records a finished pass; the next look waits", async () => {
    const store = new MemoryStore();
    for (let i = 0; i < 7; i++) store.put(`prod/a/${i}.bin`, crypto.randomBytes(1000 + i));
    expect(await tick(deps(store))).toBe(IDLE_CHECK_MS);
    for (let i = 0; i < 7; i++) expect(isSealedStart(store.get(`prod/a/${i}.bin`)!)).toBe(true);
    const found = jobKeys();
    if (!("keys" in found)) throw new Error("no keys");
    const progress: ProgressRecord = await readProgress(store, found.keys);
    expect(progress.pass).toBeNull();
    expect(progress.lastComplete?.counts.encrypted).toBe(7);
    const writes = store.written.length;
    expect(await tick(deps(store))).toBe(IDLE_CHECK_MS);
    expect(store.written.length).toBe(writes);
  });

  test("another container holding the lock: nothing is touched", async () => {
    const store = new MemoryStore();
    store.put("prod/a/x.bin", crypto.randomBytes(100));
    const held = { value: true };
    expect(await tick(deps(store, { lock: fakeLock(held) }))).toBe(LOCK_RETRY_MS);
    expect(isSealedStart(store.get("prod/a/x.bin")!)).toBe(false);
  });

  test("paused by an admin: nothing is touched until it carries on", async () => {
    const store = new MemoryStore();
    store.put("prod/a/y.bin", crypto.randomBytes(100));
    const found = jobKeys();
    if (!("keys" in found)) throw new Error("no keys");
    await writeControl(store, { version: 1, paused: true }, found.keys);
    await tick(deps(store));
    expect(isSealedStart(store.get("prod/a/y.bin")!)).toBe(false);
    expect((await readControl(store, found.keys)).paused).toBe(true);
    await writeControl(store, { version: 1, paused: false }, found.keys);
    await tick(deps(store));
    expect(isSealedStart(store.get("prod/a/y.bin")!)).toBe(true);
  });

  test("a demo server or a server without a key does nothing", async () => {
    const store = new MemoryStore();
    store.put("prod/a/z.bin", crypto.randomBytes(100));
    expect(await tick(deps(store, { isDemo: async () => true }))).toBe(RECENT_PASS_EVERY_MS);
    delete process.env.FIRSTLINE_STORAGE_KEY;
    await tick(deps(store));
    expect(store.written).toEqual([]);
  });

  test("a shutdown stops the job within a chunk; the next start carries on from the same file", async () => {
    const store = new MemoryStore();
    for (let i = 0; i < 6; i++) store.put(`prod/s/${i}.bin`, crypto.randomBytes(200_000));
    const before = new Map([...store.objects].map(([k, o]) => [k, o.body]));
    let reads = 0;
    const stopping = () => ++reads > 40;
    expect(await tick(deps(store, { stopping }))).toBe(IDLE_CHECK_MS);
    const found = jobKeys();
    if (!("keys" in found)) throw new Error("no keys");
    const stopped = await readProgress(store, found.keys);
    expect(stopped.pass?.stopped).toBe("shutdown");
    // Every file is whole: encrypted, or still exactly as it was.
    for (const [k, body] of before) {
      const now = store.get(k)!;
      expect(isSealedStart(now) || now.equals(body)).toBe(true);
    }
    await tick(deps(store));
    for (let i = 0; i < 6; i++) expect(isSealedStart(store.get(`prod/s/${i}.bin`)!)).toBe(true);
    const done = await readProgress(store, found.keys);
    expect(done.lastComplete?.counts.encrypted).toBeGreaterThan(0);
    expect([...store.objects.keys()].filter((k) => k.includes("/pending/"))).toEqual([]);
  });

  test("an admin's check finds a file damaged in storage, lists it and goes on with the rest", async () => {
    const store = new MemoryStore();
    for (let i = 0; i < 4; i++) store.put(`prod/c/${i}.bin`, crypto.randomBytes(150_000));
    await tick(deps(store));
    const found = jobKeys();
    if (!("keys" in found)) throw new Error("no keys");
    const damaged = Buffer.from(store.get("prod/c/1.bin")!);
    damaged[HEADER_BYTES + 70_000] ^= 1;
    store.put("prod/c/1.bin", damaged);
    store.put("prod/c/2.bin", store.get("prod/c/2.bin")!.subarray(0, 100_000));
    // A plain pass only reads each header: nothing to see yet.
    await tick(deps(store, { now: () => new Date(Date.now() + 7 * 3600_000) }));
    await writeControl(store, { version: 1, paused: false, runRequestedAt: new Date(Date.now() + 8 * 3600_000).toISOString() }, found.keys);
    await tick(deps(store, { now: () => new Date(Date.now() + 9 * 3600_000) }));
    const last = (await readProgress(store, found.keys)).lastComplete!;
    expect(last.kind).toBe("check");
    expect(last.counts.checked).toBe(4);
    expect(last.counts.damaged).toBe(2);
    expect(last.problems.map((p) => p.key).sort()).toEqual(["prod/c/1.bin", "prod/c/2.bin"]);
    // Only read: the damaged files are as they were, the others still open.
    expect(store.get("prod/c/1.bin")!.equals(damaged)).toBe(true);
  });

  test("a rotation: files on the previous key move to the new one, and files still open meanwhile", async () => {
    const store = new MemoryStore();
    const oldSetting = process.env.FIRSTLINE_STORAGE_KEY!;
    const before = storageKeyState();
    if (before.state !== "set") throw new Error("no key");
    for (let i = 0; i < 4; i++) store.put(`prod/r/${i}`, sealBuffer(crypto.randomBytes(500), before.key, `prod/r/${i}`));
    await tick(deps(store));
    process.env.FIRSTLINE_STORAGE_KEY = crypto.randomBytes(32).toString("hex");
    process.env.FIRSTLINE_STORAGE_KEY_PREVIOUS = oldSetting;
    const after = storageKeyState();
    if (after.state !== "set") throw new Error("no key");
    await tick(deps(store));
    for (let i = 0; i < 4; i++) {
      const id = store.get(`prod/r/${i}`)!.subarray(5, 13);
      expect(id.equals(after.key.id)).toBe(true);
      expect(id.equals(wrappingKeyId(before.key.key))).toBe(false);
    }
    const found = jobKeys();
    if (!("keys" in found)) throw new Error("no keys");
    const progress = await readProgress(store, found.keys);
    expect(progress.lastComplete?.counts).toMatchObject({ rewrapped: 4, previousLeft: 0, failed: 0 });
  });
});
