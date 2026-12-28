// apps/web/lib/storage/encryption/pass.test.ts
//
// A pass over Firstline's folders: it encrypts what is plain, moves what is on the previous
// key, leaves the rest, keeps its place when it stops midway and carries on from there, and
// a short pass looks only at files written since the last one. Keys and contents are made
// when the test runs.

import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import { isSealedStart, openBuffer, sealBuffer, wrappingKeyId, headerKeyId, type WrappingKey } from "../fileCrypto";
import { type ConvertContext, type JobKeys } from "./convert";
import { MemoryStore } from "./memoryStore";
import { MAX_PROBLEMS, newPass, runPass, type PassDeps, type PassRecord } from "./pass";

function newKey(): WrappingKey {
  const key = crypto.randomBytes(32);
  return { id: wrappingKeyId(key), key };
}
const sha = (b: Buffer) => crypto.createHash("sha256").update(b).digest("hex");

function deps(store: MemoryStore, keys: JobKeys, over: Partial<PassDeps> = {}): PassDeps {
  const convert: ConvertContext = { keys, runId: crypto.randomBytes(4).toString("hex"), pace: async () => {} };
  return {
    store,
    keys,
    convert,
    now: () => new Date(),
    sleep: async () => {},
    pauseMs: 0,
    save: async () => {},
    shouldStop: async () => null,
    ...over,
  };
}

function seed(store: MemoryStore, keys: JobKeys, plainCount: number, previousCount: number) {
  const plain = new Map<string, string>();
  for (let i = 0; i < plainCount; i++) {
    const key = `prod/patient-photos/p${i % 3}/${String(i).padStart(3, "0")}.jpg`;
    const bytes = crypto.randomBytes(100 + i * 37);
    store.put(key, bytes);
    plain.set(key, sha(bytes));
  }
  for (let i = 0; i < previousCount; i++) {
    const key = `dev/telegram/voice/c${i}/${i}.ogg`;
    const bytes = crypto.randomBytes(2000 + i);
    store.put(key, sealBuffer(bytes, keys.previous!, key));
    plain.set(key, sha(bytes));
  }
  return plain;
}

function allOnCurrent(store: MemoryStore, keys: JobKeys, plain: Map<string, string>) {
  for (const [key, hash] of plain) {
    const stored = store.get(key)!;
    expect(isSealedStart(stored)).toBe(true);
    expect(headerKeyId(stored).equals(keys.current.id)).toBe(true);
    expect(sha(openBuffer(stored, (id) => (id.equals(keys.current.id) ? keys.current.key : null), key))).toBe(hash);
  }
}

const fp = { current: "cccc", previous: "pppp" };

describe("a pass over the bucket", () => {
  test("encrypts plain files, moves files on the previous key, leaves the job's own folder and other folders alone", async () => {
    const store = new MemoryStore();
    const keys: JobKeys = { current: newKey(), previous: newKey() };
    const plain = seed(store, keys, 10, 4);
    const outside = crypto.randomBytes(50);
    store.put("someone-else/notes.txt", outside);
    const d = deps(store, keys);
    const record = await runPass(newPass("full", d, fp), d);
    expect(record.finishedAt).toBeDefined();
    expect(record.totals.files).toBe(14);
    expect(record.counts).toMatchObject({ checked: 14, encrypted: 10, rewrapped: 4, current: 0, failed: 0, plainLeft: 0, previousLeft: 0 });
    allOnCurrent(store, keys, plain);
    expect(store.get("someone-else/notes.txt")!.equals(outside)).toBe(true);

    // A second pass finds nothing to do.
    const again = await runPass(newPass("full", d, fp), d);
    expect(again.counts).toMatchObject({ checked: 14, current: 14, encrypted: 0, rewrapped: 0 });
  });

  test("stops midway, keeps its place, and the next run carries on without doing a file twice", async () => {
    const store = new MemoryStore();
    const keys: JobKeys = { current: newKey(), previous: newKey() };
    const plain = seed(store, keys, 9, 3);
    let saved: PassRecord | null = null;
    let looked = 0;
    const first = deps(store, keys, {
      save: async (r) => {
        saved = structuredClone(r);
      },
      shouldStop: async () => (++looked > 5 ? "paused" : null),
    });
    const stopped = await runPass(newPass("full", first, fp), first);
    expect(stopped.finishedAt).toBeUndefined();
    expect(stopped.stopped).toBe("paused");
    expect(stopped.counts.checked).toBe(5);
    expect(saved!.cursor.after).toBeDefined();

    // A restart: a new process reads the saved record and carries on.
    const writesBefore = store.written.length;
    const second = deps(store, keys);
    const done = await runPass(saved!, second);
    expect(done.finishedAt).toBeDefined();
    expect(done.counts.checked).toBe(12);
    expect(done.counts.encrypted + done.counts.rewrapped).toBe(12);
    expect(done.counts.current).toBe(0);
    // Each remaining file: one pending copy and one replace.
    expect(store.written.length - writesBefore).toBe((12 - 5) * 2);
    allOnCurrent(store, keys, plain);
  });

  test("a damaged file and a file on an unknown key are listed and the pass goes on", async () => {
    const store = new MemoryStore();
    const keys: JobKeys = { current: newKey(), previous: newKey() };
    const plain = seed(store, keys, 4, 2);
    const broken = "prod/zz/broken.bin";
    const bad = sealBuffer(crypto.randomBytes(70_000), keys.previous!, broken);
    bad[200] ^= 1;
    store.put(broken, bad);
    store.put("prod/zz/other.bin", sealBuffer(crypto.randomBytes(10), newKey(), "prod/zz/other.bin"));
    const d = deps(store, keys);
    const record = await runPass(newPass("full", d, fp), d);
    expect(record.finishedAt).toBeDefined();
    expect(record.counts).toMatchObject({ encrypted: 4, rewrapped: 2, damaged: 1, unknownKey: 1, previousLeft: 1 });
    expect(record.problems.map((p) => [p.key, p.kind]).sort()).toEqual([
      [broken, "damaged"],
      ["prod/zz/other.bin", "unknown-key"],
    ]);
    expect(store.get(broken)!.equals(bad)).toBe(true);
    allOnCurrent(store, keys, plain);
  });

  test("lists at most a fixed number of problem files by name; the counts cover all", async () => {
    const store = new MemoryStore();
    const keys: JobKeys = { current: newKey(), previous: null };
    const other = newKey();
    for (let i = 0; i < MAX_PROBLEMS + 5; i++) store.put(`prod/x/${i}`, sealBuffer(Buffer.from("x"), other, `prod/x/${i}`));
    const d = deps(store, keys);
    const record = await runPass(newPass("full", d, fp), d);
    expect(record.counts.unknownKey).toBe(MAX_PROBLEMS + 5);
    expect(record.problems.length).toBe(MAX_PROBLEMS);
  });

  test("storage gone for a moment: the pass stops and keeps its place", async () => {
    const store = new MemoryStore();
    const keys: JobKeys = { current: newKey(), previous: null };
    seed(store, keys, 8, 0);
    store.beforeWrite = () => {
      throw new Error("storage unreachable");
    };
    const d = deps(store, keys);
    const record = await runPass(newPass("full", d, fp), d);
    expect(record.stopped).toBe("storage");
    expect(record.finishedAt).toBeUndefined();
    // Nothing was changed: every file is still plain.
    for (const [key, o] of store.objects) if (key.startsWith("prod/")) expect(isSealedStart(o.body)).toBe(false);
  });

  test("a short pass looks only at files written since the last one", async () => {
    const store = new MemoryStore();
    const keys: JobKeys = { current: newKey(), previous: null };
    const old = new Date(Date.now() - 24 * 3600_000);
    store.now = () => old;
    seed(store, keys, 5, 0);
    store.now = () => new Date();
    store.put("prod/new/fresh.jpg", crypto.randomBytes(300));
    const d = deps(store, keys);
    const record = await runPass(newPass("recent", d, fp, new Date(Date.now() - 3600_000)), d);
    expect(record.totals.files).toBe(1);
    expect(record.counts).toMatchObject({ checked: 1, encrypted: 1 });
    expect(isSealedStart(store.get("prod/patient-photos/p0/000.jpg")!)).toBe(false);
  });
});
