// apps/web/lib/storage/encryption/convert.test.ts
//
// One stored file moved to the current key without ever losing it: plain files are
// encrypted, files on the previous key get a new header and keep their chunks, and every
// way the copy, the replace or the file itself can go wrong leaves a readable file.
// Keys and contents are made when the test runs.

import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import {
  CHUNK_BYTES,
  ENCRYPTED_METADATA_KEY,
  HEADER_BYTES,
  isSealedStart,
  openBuffer,
  sealBuffer,
  wrappingKeyId,
  type WrappingKey,
} from "../fileCrypto";
import { convertFile, PENDING_PREFIX, PENDING_SOURCE_META, recoverPending, type ConvertContext, type JobKeys } from "./convert";
import { MemoryStore } from "./memoryStore";

function newKey(): WrappingKey {
  const key = crypto.randomBytes(32);
  return { id: wrappingKeyId(key), key };
}
const sha = (b: Buffer) => crypto.createHash("sha256").update(b).digest("hex");
const finder = (...keys: WrappingKey[]) => (id: Buffer) => keys.find((k) => k.id.equals(id))?.key ?? null;

function setup(previous = false) {
  const keys: JobKeys = { current: newKey(), previous: previous ? newKey() : null };
  const ctx: ConvertContext = { keys, runId: crypto.randomBytes(4).toString("hex"), pace: async () => {} };
  return { keys, ctx, store: new MemoryStore() };
}

const pendingLeft = (store: MemoryStore) => [...store.objects.keys()].filter((k) => k.startsWith(PENDING_PREFIX));

describe("encrypting a plain file in place", () => {
  test("sizes at chunk edges come back byte for byte, encrypted with the current key", async () => {
    for (const size of [0, 1, CHUNK_BYTES - 1, CHUNK_BYTES, CHUNK_BYTES + 1, 3 * CHUNK_BYTES + 17]) {
      const { keys, ctx, store } = setup();
      const plain = crypto.randomBytes(size);
      const key = `prod/patient-photos/p1/${size}.jpg`;
      store.put(key, plain, { contentType: "image/jpeg", metadata: { userid: "u1" }, cacheControl: "private" });
      const outcome = await convertFile(store, key, ctx);
      expect(outcome).toEqual({ kind: "encrypted", plainBytes: size });
      const stored = store.get(key)!;
      expect(isSealedStart(stored)).toBe(true);
      expect(sha(openBuffer(stored, finder(keys.current), key))).toBe(sha(plain));
      const headers = store.objects.get(key)!.headers;
      expect(headers.contentType).toBe("image/jpeg");
      expect(headers.cacheControl).toBe("private");
      expect(headers.metadata).toEqual({ userid: "u1", [ENCRYPTED_METADATA_KEY]: "fle1" });
      expect(pendingLeft(store)).toEqual([]);
    }
  });

  test("a file already on the current key is left alone (nothing written)", async () => {
    const { keys, ctx, store } = setup();
    const key = "prod/telegram/photos/1/a.jpg";
    store.put(key, sealBuffer(crypto.randomBytes(1000), keys.current, key));
    const before = store.get(key)!;
    expect(await convertFile(store, key, ctx)).toEqual({ kind: "current" });
    expect(store.written).toEqual([]);
    expect(store.get(key)!.equals(before)).toBe(true);
  });

  test("a file on a key this server doesn't have is reported and left alone", async () => {
    const { ctx, store } = setup();
    const key = "prod/x/b.pdf";
    const other = newKey();
    store.put(key, sealBuffer(crypto.randomBytes(500), other, key));
    const before = store.get(key)!;
    const outcome = await convertFile(store, key, ctx);
    expect(outcome.kind).toBe("unknown-key");
    expect(store.written).toEqual([]);
    expect(store.get(key)!.equals(before)).toBe(true);
  });

  test("a file deleted while the job copies it is not brought back", async () => {
    const { ctx, store } = setup();
    const key = "prod/patient-photos/p2/c.jpg";
    store.put(key, crypto.randomBytes(5000));
    store.beforeRead = (k) => {
      if (k.startsWith(PENDING_PREFIX)) store.objects.delete(key);
    };
    expect(await convertFile(store, key, ctx)).toEqual({ kind: "skipped", why: "gone" });
    expect(store.objects.has(key)).toBe(false);
    expect(pendingLeft(store)).toEqual([]);
  });

  test("a file replaced while the job copies it keeps the new version", async () => {
    const { ctx, store, keys } = setup();
    const key = "prod/backups/uploads/u1/session.json";
    store.put(key, Buffer.from("old plain"));
    const newer = sealBuffer(Buffer.from("newer, stored by the app"), keys.current, key);
    store.beforeRead = (k) => {
      if (k.startsWith(PENDING_PREFIX) && !store.get(key)!.equals(newer)) store.put(key, newer);
    };
    expect(await convertFile(store, key, ctx)).toEqual({ kind: "skipped", why: "changed" });
    expect(store.get(key)!.equals(newer)).toBe(true);
    expect(pendingLeft(store)).toEqual([]);
  });

  test("a copy damaged on its way to storage is caught before the file is touched", async () => {
    const { ctx, store } = setup();
    const key = "prod/a/d.bin";
    const plain = crypto.randomBytes(3 * CHUNK_BYTES);
    store.put(key, plain);
    store.beforeWrite = (k, body) => {
      if (!k.startsWith(PENDING_PREFIX)) return;
      const bad = Buffer.from(body);
      bad[HEADER_BYTES + 10] ^= 1;
      return bad;
    };
    const outcome = await convertFile(store, key, ctx);
    expect(outcome.kind).toBe("failed");
    expect(store.get(key)!.equals(plain)).toBe(true);
    expect(pendingLeft(store)).toEqual([]);
  });

  test("a replace that comes out damaged is written again from the verified copy", async () => {
    const { keys, ctx, store } = setup();
    const key = "prod/a/e.bin";
    const plain = crypto.randomBytes(2 * CHUNK_BYTES + 5);
    store.put(key, plain);
    let damaged = 0;
    store.beforeWrite = (k, body) => {
      if (k !== key || damaged > 0) return;
      damaged += 1;
      const bad = Buffer.from(body);
      bad[bad.length - 3] ^= 1;
      return bad;
    };
    expect(await convertFile(store, key, ctx)).toEqual({ kind: "encrypted", plainBytes: plain.length });
    expect(sha(openBuffer(store.get(key)!, finder(keys.current), key))).toBe(sha(plain));
    expect(pendingLeft(store)).toEqual([]);
  });

  test("a replace that keeps coming out damaged keeps the verified copy, and the next pass puts it back", async () => {
    const { keys, ctx, store } = setup();
    const key = "prod/a/f.bin";
    const plain = crypto.randomBytes(CHUNK_BYTES + 9);
    store.put(key, plain);
    store.beforeWrite = (k, body) => {
      if (k !== key) return;
      const bad = Buffer.from(body);
      bad[HEADER_BYTES + 1] ^= 1;
      return bad;
    };
    const outcome = await convertFile(store, key, ctx);
    expect(outcome.kind).toBe("failed");
    const kept = pendingLeft(store);
    expect(kept.length).toBe(1);
    expect(outcome.kind === "failed" && outcome.keptCopy).toBe(kept[0]);
    // The verified copy opens to the file's bytes.
    expect(sha(openBuffer(store.get(kept[0])!, finder(keys.current), key))).toBe(sha(plain));

    store.beforeWrite = null;
    expect(await recoverPending(store, kept[0], keys, ctx)).toBe("restored");
    expect(sha(openBuffer(store.get(key)!, finder(keys.current), key))).toBe(sha(plain));
    expect(pendingLeft(store)).toEqual([]);
  });

  test("a stop midway (storage gone during the replace) leaves the file as it was; the leftover copy is cleared", async () => {
    const { keys, ctx, store } = setup();
    const key = "prod/a/g.bin";
    const plain = crypto.randomBytes(4 * CHUNK_BYTES);
    store.put(key, plain);
    store.beforeWrite = (k) => {
      if (k === key) throw new Error("connection reset");
    };
    await expect(convertFile(store, key, ctx)).rejects.toThrow("connection reset");
    expect(store.get(key)!.equals(plain)).toBe(true);
    const left = pendingLeft(store);
    expect(left.length).toBe(1);
    expect(decodeURIComponent(store.objects.get(left[0])!.headers.metadata![PENDING_SOURCE_META])).toBe(key);
    store.beforeWrite = null;
    expect(await recoverPending(store, left[0], keys, ctx)).toBe("removed");
    expect(store.get(key)!.equals(plain)).toBe(true);
    // And the next pass encrypts it.
    expect((await convertFile(store, key, ctx)).kind).toBe("encrypted");
  });

  test("a leftover copy of a file that was deleted meanwhile is removed", async () => {
    const { keys, ctx, store } = setup();
    const key = "prod/a/h.bin";
    store.put(key, crypto.randomBytes(100));
    store.beforeWrite = (k) => {
      if (k === key) throw new Error("stopped");
    };
    await expect(convertFile(store, key, ctx)).rejects.toThrow();
    store.objects.delete(key);
    const [left] = pendingLeft(store);
    expect(await recoverPending(store, left, keys, ctx)).toBe("removed");
    expect(store.objects.size).toBe(0);
  });
});

describe("moving a file from the previous key", () => {
  test("the header is wrapped by the current key, the chunks stay, the bytes are the same", async () => {
    const { keys, ctx, store } = setup(true);
    const key = "prod/internal-messages/t1/voice.ogg";
    const plain = crypto.randomBytes(5 * CHUNK_BYTES + 123);
    const old = sealBuffer(plain, keys.previous!, key);
    store.put(key, old, { contentType: "audio/ogg", metadata: { [ENCRYPTED_METADATA_KEY]: "fle1" } });
    expect(await convertFile(store, key, ctx)).toEqual({ kind: "rewrapped", plainBytes: plain.length });
    const now = store.get(key)!;
    expect(now.subarray(HEADER_BYTES).equals(old.subarray(HEADER_BYTES))).toBe(true);
    expect(now.subarray(0, HEADER_BYTES).equals(old.subarray(0, HEADER_BYTES))).toBe(false);
    // Opens with the current key alone; the previous key no longer opens it.
    expect(sha(openBuffer(now, finder(keys.current), key))).toBe(sha(plain));
    expect(() => openBuffer(now, finder(keys.previous!), key)).toThrow();
    expect(store.objects.get(key)!.headers.contentType).toBe("audio/ogg");
  });

  test("a damaged file on the previous key is reported and left exactly as it was", async () => {
    const { keys, ctx, store } = setup(true);
    const key = "prod/a/broken.bin";
    const old = sealBuffer(crypto.randomBytes(3 * CHUNK_BYTES), keys.previous!, key);
    old[HEADER_BYTES + CHUNK_BYTES + 40] ^= 1;
    store.put(key, old);
    const outcome = await convertFile(store, key, ctx);
    expect(outcome.kind).toBe("damaged");
    expect(outcome.kind === "damaged" && outcome.onPrevious).toBe(true);
    expect(store.get(key)!.equals(old)).toBe(true);
    expect(pendingLeft(store)).toEqual([]);
  });

  test("a damaged header or a cut-off file is reported without reading further", async () => {
    const { keys, ctx, store } = setup(true);
    const a = "prod/a/header.bin";
    const badHeader = sealBuffer(crypto.randomBytes(1000), keys.previous!, a);
    badHeader[30] ^= 1;
    store.put(a, badHeader);
    expect((await convertFile(store, a, ctx)).kind).toBe("damaged");
    const b = "prod/a/short.bin";
    store.put(b, sealBuffer(crypto.randomBytes(CHUNK_BYTES * 2), keys.current, b).subarray(0, HEADER_BYTES + 10));
    expect((await convertFile(store, b, ctx)).kind).toBe("damaged");
    expect(store.written).toEqual([]);
  });
});
