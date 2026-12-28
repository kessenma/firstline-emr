// apps/web/lib/storage/fileCrypto.test.ts
//
// The stored-file format: sizes at chunk edges, whole and ranged reads, and the
// changes it must refuse. Keys and contents are made when the test runs.

import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import {
  CHUNK_BYTES,
  ChunkOpener,
  FileOpenError,
  FileSealer,
  HEADER_BYTES,
  SEALED_CHUNK_BYTES,
  isSealedStart,
  openBuffer,
  openChunks,
  openHeader,
  planRange,
  plainSizeOf,
  rewrapHeader,
  sealBuffer,
  sealStream,
  sealedSize,
  wrappingKeyId,
  type WrappingKey,
} from "./fileCrypto";

function newKey(): WrappingKey {
  const key = crypto.randomBytes(32);
  return { id: wrappingKeyId(key), key };
}
const finder = (...keys: WrappingKey[]) => (id: Buffer) => keys.find((k) => k.id.equals(id))?.key ?? null;

async function collect(source: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const p of source) parts.push(Buffer.from(p));
  return Buffer.concat(parts);
}

async function* inPieces(bytes: Uint8Array, size: number) {
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
}

async function readRange(stored: Buffer, key: WrappingKey, path: string, start: number, end: number) {
  const plainSize = plainSizeOf(stored.length)!;
  const file = openHeader(stored.subarray(0, HEADER_BYTES), finder(key), path);
  const plan = planRange(plainSize, start, end);
  return collect(openChunks(file, inPieces(stored.subarray(plan.storedStart, plan.storedEnd), 1000), plan));
}

const EDGES = [0, 1, CHUNK_BYTES - 1, CHUNK_BYTES, CHUNK_BYTES + 1, 3 * CHUNK_BYTES, 3 * CHUNK_BYTES + 77];

describe("stored-file format", () => {
  test("stored and plain sizes match at every chunk edge", () => {
    for (const n of EDGES) {
      expect(plainSizeOf(sealedSize(n))).toBe(n);
    }
    expect(plainSizeOf(HEADER_BYTES + 3)).toBeNull();
    expect(plainSizeOf(10)).toBeNull();
  });

  test("a file opens to its bytes and its plain bytes don't show in what is stored", () => {
    const key = newKey();
    for (const n of EDGES) {
      const plain = crypto.randomBytes(n);
      const stored = sealBuffer(plain, key, "prod/patient-photos/p1/a.jpg");
      expect(stored.length).toBe(sealedSize(n));
      expect(isSealedStart(stored)).toBe(true);
      if (n >= 16) expect(stored.includes(plain.subarray(0, 16))).toBe(false);
      expect(openBuffer(stored, finder(key), "prod/patient-photos/p1/a.jpg").equals(plain)).toBe(true);
    }
  });

  test("sealing in uneven pieces gives a file that opens the same", async () => {
    const key = newKey();
    const plain = crypto.randomBytes(2 * CHUNK_BYTES + 5000);
    const stored = await collect(sealStream(inPieces(plain, 7777), key, "k"));
    expect(stored.length).toBe(sealedSize(plain.length));
    expect(openBuffer(stored, finder(key), "k").equals(plain)).toBe(true);
  });

  test("ranges decrypt only the chunks they need and give exactly the bytes asked for", async () => {
    const key = newKey();
    const plain = crypto.randomBytes(5 * CHUNK_BYTES + 123);
    const stored = sealBuffer(plain, key, "prod/audio/c/v.ogg");
    const cases: [number, number][] = [
      [0, 0],
      [0, 99],
      [CHUNK_BYTES - 1, CHUNK_BYTES],
      [2 * CHUNK_BYTES + 3, 4 * CHUNK_BYTES + 9],
      [plain.length - 1, plain.length - 1],
      [plain.length - 500, plain.length + 10_000],
    ];
    for (const [start, end] of cases) {
      const got = await readRange(stored, key, "prod/audio/c/v.ogg", start, end);
      expect(got.equals(plain.subarray(start, Math.min(end, plain.length - 1) + 1))).toBe(true);
    }
    const plan = planRange(plain.length, 2 * CHUNK_BYTES + 3, 2 * CHUNK_BYTES + 10);
    expect(plan.storedEnd - plan.storedStart).toBe(SEALED_CHUNK_BYTES);
  });

  test("an empty file still checks its one chunk", async () => {
    const key = newKey();
    const stored = sealBuffer(Buffer.alloc(0), key, "e");
    expect((await readRange(stored, key, "e", 0, -1)).length).toBe(0);
    const bad = Buffer.from(stored);
    bad[bad.length - 1] ^= 1;
    await expect(readRange(bad, key, "e", 0, -1)).rejects.toThrow(FileOpenError);
  });

  test("another path, another key, a changed byte, a cut or reordered file are refused", async () => {
    const key = newKey();
    const plain = crypto.randomBytes(3 * CHUNK_BYTES + 5);
    const stored = sealBuffer(plain, key, "prod/a/1.pdf");
    expect(() => openBuffer(stored, finder(key), "prod/a/2.pdf")).toThrow(FileOpenError);
    expect(() => openBuffer(stored, finder(newKey()), "prod/a/1.pdf")).toThrow("storage key this server doesn't have");
    const flipped = Buffer.from(stored);
    flipped[HEADER_BYTES + 99] ^= 1;
    expect(() => openBuffer(flipped, finder(key), "prod/a/1.pdf")).toThrow(FileOpenError);
    const headerFlipped = Buffer.from(stored);
    headerFlipped[20] ^= 1;
    expect(() => openBuffer(headerFlipped, finder(key), "prod/a/1.pdf")).toThrow(FileOpenError);
    // Cut at a chunk edge: what is left looks like a whole file whose last chunk isn't marked last.
    expect(() => openBuffer(stored.subarray(0, HEADER_BYTES + SEALED_CHUNK_BYTES), finder(key), "prod/a/1.pdf")).toThrow(
      FileOpenError,
    );
    const swapped = Buffer.from(stored);
    stored.copy(swapped, HEADER_BYTES, HEADER_BYTES + SEALED_CHUNK_BYTES, HEADER_BYTES + 2 * SEALED_CHUNK_BYTES);
    stored.copy(swapped, HEADER_BYTES + SEALED_CHUNK_BYTES, HEADER_BYTES, HEADER_BYTES + SEALED_CHUNK_BYTES);
    expect(() => openBuffer(swapped, finder(key), "prod/a/1.pdf")).toThrow(FileOpenError);
    // A stream that ends early is refused, not answered short.
    const file = openHeader(stored.subarray(0, HEADER_BYTES), finder(key), "prod/a/1.pdf");
    const plan = planRange(plain.length);
    await expect(collect(openChunks(file, inPieces(stored.subarray(HEADER_BYTES, stored.length - 1), 4096), plan))).rejects.toThrow(
      "ends early",
    );
  });

  test("each file gets its own data key", () => {
    const key = newKey();
    const plain = crypto.randomBytes(100);
    const a = sealBuffer(plain, key, "x");
    const b = sealBuffer(plain, key, "x");
    expect(a.equals(b)).toBe(false);
    expect(a.subarray(0, 13).equals(b.subarray(0, 13))).toBe(true);
  });

  test("a sealer refuses bytes after it finished", () => {
    const sealer = new FileSealer(newKey(), "x");
    sealer.finish();
    expect(() => sealer.push(Buffer.from("more"))).toThrow();
  });
});

describe("key rotation: a new header for the same chunks", () => {
  test("the rewrapped file opens with the new key alone, to the same bytes", () => {
    const oldKey = newKey();
    const newer = newKey();
    const plain = crypto.randomBytes(2 * CHUNK_BYTES + 99);
    const stored = sealBuffer(plain, oldKey, "prod/a/b.jpg");
    const header = rewrapHeader(stored.subarray(0, HEADER_BYTES), finder(oldKey), "prod/a/b.jpg", newer);
    expect(header.length).toBe(HEADER_BYTES);
    const moved = Buffer.concat([header, stored.subarray(HEADER_BYTES)]);
    expect(openBuffer(moved, finder(newer), "prod/a/b.jpg").equals(plain)).toBe(true);
    expect(() => openBuffer(moved, finder(oldKey), "prod/a/b.jpg")).toThrow(FileOpenError);
    // Only a key that opens the old header can give it a new one.
    expect(() => rewrapHeader(stored.subarray(0, HEADER_BYTES), finder(newer), "prod/a/b.jpg", newer)).toThrow(FileOpenError);
  });

  test("a chunk opener fed stored bytes in any pieces gives the plain bytes and notices a cut or a change", () => {
    const key = newKey();
    for (const size of [0, 5, CHUNK_BYTES, CHUNK_BYTES + 1, 3 * CHUNK_BYTES - 2]) {
      const plain = crypto.randomBytes(size);
      const stored = sealBuffer(plain, key, "p");
      const opener = new ChunkOpener(openHeader(stored.subarray(0, HEADER_BYTES), finder(key), "p"), size);
      const out: Buffer[] = [];
      for (let i = HEADER_BYTES; i < stored.length; i += 7777) out.push(...opener.push(stored.subarray(i, i + 7777)));
      opener.finish();
      expect(Buffer.concat(out).equals(plain)).toBe(true);
    }
    const stored = sealBuffer(crypto.randomBytes(2 * CHUNK_BYTES), key, "p");
    const cut = new ChunkOpener(openHeader(stored.subarray(0, HEADER_BYTES), finder(key), "p"), 2 * CHUNK_BYTES);
    cut.push(stored.subarray(HEADER_BYTES, stored.length - 10));
    expect(() => cut.finish()).toThrow(FileOpenError);
    const changed = Buffer.from(stored);
    changed[HEADER_BYTES + 5] ^= 1;
    const bad = new ChunkOpener(openHeader(changed.subarray(0, HEADER_BYTES), finder(key), "p"), 2 * CHUNK_BYTES);
    expect(() => bad.push(changed.subarray(HEADER_BYTES))).toThrow(FileOpenError);
  });
});
