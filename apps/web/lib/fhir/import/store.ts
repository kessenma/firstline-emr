// lib/fhir/import/store.ts
//
// Object storage access the import needs: stream an upload to a local file, put the staged
// plan under a chosen key, and read it back from a byte offset (each apply step continues
// where the last one stopped, without re-reading the file). Goes through `storageService`,
// the app's one door to object storage. Tests swap in a folder on disk.

import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ImportFileError } from "./parse";

/** The app's one storage door, loaded on first use so tests with a folder store never load it. */
async function storage() {
  return (await import("@/lib/storage")).storageService;
}

export interface ImportObjectStore {
  /** Streams an object into a local file; refuses past `maxBytes`. Returns the bytes written. */
  download(key: string, destPath: string, maxBytes: number): Promise<number>;
  /** Stores a local file under exactly `key`. */
  upload(key: string, srcPath: string, contentType: string): Promise<void>;
  /** The object's bytes from `offset` to the end. */
  readFrom(key: string, offset: number): Promise<Readable>;
  /** Deletes the object; missing objects are fine. */
  remove(key: string): Promise<void>;
}

function limitStream(maxBytes: number): Transform {
  let total = 0;
  return new Transform({
    transform(chunk: Buffer, _enc, done) {
      total += chunk.length;
      if (total > maxBytes) done(new ImportFileError("too_large"));
      else done(null, chunk);
    },
  });
}

/** A folder on disk standing in for the bucket (tests, local scripts). */
export function folderImportStore(root: string): ImportObjectStore {
  const pathOf = (key: string) => join(root, key.replace(/\.\.+/g, "_"));
  return {
    async download(key, destPath, maxBytes) {
      await pipeline(
        createReadStream(pathOf(key)),
        limitStream(maxBytes),
        createWriteStream(destPath),
      );
      return (await stat(destPath)).size;
    },
    async upload(key, srcPath) {
      await mkdir(dirname(pathOf(key)), { recursive: true });
      await pipeline(createReadStream(srcPath), createWriteStream(pathOf(key)));
    },
    async readFrom(key, offset) {
      const { size } = await stat(pathOf(key));
      if (offset >= size) return Readable.from([]);
      return createReadStream(pathOf(key), { start: offset });
    },
    async remove(key) {
      await rm(pathOf(key), { force: true });
    },
  };
}

/** The S3-compatible bucket configured for the app (RustFS in production), through storageService. */
export function s3ImportStore(): ImportObjectStore {
  if (!process.env.OBJECT_STORAGE_ENDPOINT || !process.env.OBJECT_STORAGE_BUCKET) {
    throw new Error("Object storage is not configured");
  }
  return {
    async download(key, destPath, maxBytes) {
      await pipeline(
        await (await storage()).openObjectFrom(key),
        limitStream(maxBytes),
        createWriteStream(destPath),
      );
      return (await stat(destPath)).size;
    },
    async upload(key, srcPath, contentType) {
      const { size } = await stat(srcPath);
      await (await storage()).putObjectStreamAt(key, createReadStream(srcPath), size, contentType);
    },
    async readFrom(key, offset) {
      return (await storage()).openObjectFrom(key, offset);
    },
    async remove(key) {
      await (await storage()).removeObjectAt(key);
    },
  };
}

let override: ImportObjectStore | null = null;
let cached: ImportObjectStore | null = null;

/** The store the import steps use. */
export function getImportStore(): ImportObjectStore {
  if (override) return override;
  cached ??= s3ImportStore();
  return cached;
}

/** Tests: use another store (null restores the default). */
export function setImportStore(store: ImportObjectStore | null): void {
  override = store;
}

/** Lines of a byte stream with the byte offset just past each line (relative to `base`). */
export async function* linesWithOffsets(
  stream: AsyncIterable<Buffer | Uint8Array | string>,
  base: number,
): AsyncGenerator<{ line: string; end: number }> {
  let pending: Buffer[] = [];
  let pendingLength = 0;
  let position = base;
  for await (const raw of stream) {
    let chunk =
      typeof raw === "string"
        ? Buffer.from(raw)
        : Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
    let nl = chunk.indexOf(0x0a);
    while (nl >= 0) {
      pending.push(chunk.subarray(0, nl));
      pendingLength += nl;
      position += pendingLength + 1;
      const line = Buffer.concat(pending, pendingLength).toString("utf8");
      pending = [];
      pendingLength = 0;
      yield { line, end: position };
      chunk = chunk.subarray(nl + 1);
      nl = chunk.indexOf(0x0a);
    }
    if (chunk.length) {
      pending.push(Buffer.from(chunk));
      pendingLength += chunk.length;
    }
  }
  if (pendingLength) {
    position += pendingLength;
    yield {
      line: Buffer.concat(pending, pendingLength).toString("utf8"),
      end: position,
    };
  }
}
