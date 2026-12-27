// apps/web/lib/storage/encryption/convert.ts
//
// One stored file, moved to the current storage key without ever losing it
// (docs/features/stored-data-encryption/plan.md, D6 and D8):
//
//   1. Read the first 80 bytes: a plain file (no header), a file on the previous key, a
//      file already on the current key (nothing to do), or one this server can't open.
//   2. Read the whole file (the version step 1 saw) and write the encrypted copy to a
//      pending object outside Firstline's folders, hashing the plain bytes on the way.
//      A plain file is sealed with a new data key; a file on the previous key keeps its
//      chunks and gets a header wrapped by the current key.
//   3. Read the pending copy back, open it with the current key and compare the hash of
//      its plain bytes with step 2's. A copy that doesn't match is removed; the original
//      is untouched.
//   4. Replace the original with the verified copy, only if it is still the version step
//      1 saw (a file written or deleted meanwhile is left alone).
//   5. Read the original back and compare the hash again. Only then is the pending copy
//      removed. If the replaced file doesn't check out, the verified pending copy stays
//      (recoverPending puts it back on the next pass).
//
// Every step streams one 64 KiB chunk at a time: no file is held whole in memory.

import crypto from "node:crypto";
import {
  ChunkOpener,
  ENCRYPTED_METADATA_KEY,
  ENCRYPTED_METADATA_VALUE,
  FileOpenError,
  FileSealer,
  HEADER_BYTES,
  headerKeyId,
  isSealedStart,
  openHeader,
  plainSizeOf,
  rewrapHeader,
  sealedSize,
  type WrappingKey,
} from "../fileCrypto";
import { storageKeyFingerprint } from "../storageKey";
import { collect, type JobStore, type ObjectHeaders, type ObjectRead } from "./store";

/** Where pending copies are written: outside every folder Firstline lists or serves. */
export const SYSTEM_PREFIX = "firstline-system/storage-encryption/";
export const PENDING_PREFIX = `${SYSTEM_PREFIX}pending/`;
/** Metadata on a pending copy naming the file it belongs to (URI-encoded). */
export const PENDING_SOURCE_META = "firstline-job-source";

export interface JobKeys {
  current: WrappingKey;
  previous: WrappingKey | null;
}

export interface ConvertContext {
  keys: JobKeys;
  /** Names this run's pending copies, so two runs never share one. */
  runId: string;
  /** Waits as long as the job's pace asks before `bytes` more are read. */
  pace: (bytes: number) => Promise<void>;
  /** Open files already on the current key whole too, to find damaged ones (an admin's check). */
  verify?: boolean;
}

export type FileOutcome =
  | { kind: "current" }
  | { kind: "encrypted"; plainBytes: number }
  | { kind: "rewrapped"; plainBytes: number }
  /** Gone, or written by someone else while the job worked on it: nothing to do. */
  | { kind: "skipped"; why: "gone" | "changed" }
  | { kind: "damaged"; detail: string; onPrevious: boolean }
  | { kind: "unknown-key"; fingerprint: string }
  | { kind: "failed"; detail: string; onPrevious: boolean; plain: boolean; keptCopy?: string };

export function pendingKeyFor(key: string, runId: string): string {
  const digest = crypto.createHash("sha256").update(key, "utf8").digest("hex").slice(0, 24);
  return `${PENDING_PREFIX}${digest}-${runId}`;
}

/**
 * Thrown by a pace function when the server is shutting down: the file being worked on is
 * left as it is (a replace is one write that either happens whole or not at all), and the
 * pass carries on from it after the restart.
 */
export class JobStopping extends Error {
  constructor() {
    super("the server is shutting down");
    this.name = "JobStopping";
  }
}

async function* paced(source: AsyncIterable<Uint8Array>, pace: (n: number) => Promise<void>): AsyncGenerator<Uint8Array> {
  for await (const piece of source) {
    await pace(piece.length);
    yield piece;
  }
}

/** The first `n` bytes of a stream, and the rest of it. */
async function split(
  source: AsyncIterable<Uint8Array>,
  n: number,
): Promise<{ head: Buffer; rest: AsyncIterable<Uint8Array> }> {
  const it = source[Symbol.asyncIterator]();
  const parts: Buffer[] = [];
  let got = 0;
  while (got < n) {
    const r = await it.next();
    if (r.done) break;
    const piece = Buffer.from(r.value.buffer, r.value.byteOffset, r.value.byteLength);
    parts.push(piece);
    got += piece.length;
  }
  const first = Buffer.concat(parts);
  async function* rest(): AsyncGenerator<Uint8Array> {
    if (first.length > n) yield first.subarray(n);
    for (;;) {
      const r = await it.next();
      if (r.done) return;
      yield r.value;
    }
  }
  return { head: first.subarray(0, n), rest: rest() };
}

/** A plain file sealed for `path`, hashing the plain bytes; fails unless exactly `length` arrive. */
async function* sealHashing(
  source: AsyncIterable<Uint8Array>,
  wrapping: WrappingKey,
  path: string,
  length: number,
  hash: crypto.Hash,
): AsyncGenerator<Uint8Array> {
  const sealer = new FileSealer(wrapping, path);
  for await (const piece of source) {
    hash.update(piece);
    yield* sealer.push(piece);
    if (sealer.plainBytes > length) throw new Error("The file grew while it was read");
  }
  if (sealer.plainBytes !== length) throw new Error("The file was shorter than listed");
  yield* sealer.finish();
}

/** A file on the previous key with a header wrapped by the current one, hashing the plain bytes. */
async function* rewrapHashing(
  source: AsyncIterable<Uint8Array>,
  keys: JobKeys,
  path: string,
  plainSize: number,
  hash: crypto.Hash,
): AsyncGenerator<Uint8Array> {
  const { head, rest } = await split(source, HEADER_BYTES);
  const find = keyFinder(keys);
  const header = rewrapHeader(head, find, path, keys.current);
  const opener = new ChunkOpener(openHeader(head, find, path), plainSize);
  yield header;
  for await (const piece of rest) {
    for (const plain of opener.push(piece)) hash.update(plain);
    yield piece;
  }
  opener.finish();
}

function keyFinder(keys: JobKeys, currentOnly = false): (id: Buffer) => Buffer | null {
  return (id) => {
    if (keys.current.id.equals(id)) return keys.current.key;
    if (!currentOnly && keys.previous?.id.equals(id)) return keys.previous.key;
    return null;
  };
}

/**
 * Open a whole stored object that should be on the current key (bound to `path`) and
 * return the SHA-256 of its plain bytes. Throws FileOpenError when it isn't.
 */
export async function plainHashOf(read: ObjectRead, keys: JobKeys, path: string, pace: (n: number) => Promise<void>): Promise<string> {
  const { head, rest } = await split(paced(read.body, pace), HEADER_BYTES);
  if (!isSealedStart(head) || head.length < HEADER_BYTES) throw new FileOpenError("damaged", "Not an encrypted file");
  const plainSize = plainSizeOf(read.total);
  if (plainSize === null) throw new FileOpenError("damaged", "The stored file has the wrong length");
  const opener = new ChunkOpener(openHeader(head, keyFinder(keys, true), path), plainSize);
  const hash = crypto.createHash("sha256");
  for await (const piece of rest) for (const plain of opener.push(piece)) hash.update(plain);
  opener.finish();
  return hash.digest("hex");
}

/** The headers the replaced file keeps: its own, marked as encrypted. */
function keptHeaders(source: ObjectHeaders): ObjectHeaders {
  const { [ENCRYPTED_METADATA_KEY]: _flag, ...metadata } = source.metadata ?? {};
  return {
    contentType: source.contentType,
    contentDisposition: source.contentDisposition,
    cacheControl: source.cacheControl,
    contentEncoding: source.contentEncoding,
    contentLanguage: source.contentLanguage,
    metadata: { ...metadata, [ENCRYPTED_METADATA_KEY]: ENCRYPTED_METADATA_VALUE },
  };
}

type Classified =
  | { kind: "gone" }
  | { kind: "current" }
  | { kind: "plain"; total: number; etag?: string; headers: ObjectHeaders }
  | { kind: "previous"; total: number; plainSize: number; etag?: string; headers: ObjectHeaders }
  | { kind: "damaged"; detail: string; onPrevious: boolean }
  | { kind: "unknown-key"; fingerprint: string };

/** Step 1: what the object is, from its first bytes. */
export async function classify(store: JobStore, key: string, keys: JobKeys): Promise<Classified> {
  const probe = await store.read(key, { range: { start: 0, end: HEADER_BYTES - 1 } });
  if (probe === null || probe === "changed") return { kind: "gone" };
  const head = await collect(probe.body);
  const headers: ObjectHeaders = probe;
  if (!isSealedStart(head)) return { kind: "plain", total: probe.total, etag: probe.etag, headers };
  if (head.length < HEADER_BYTES) return { kind: "damaged", detail: "shorter than an encrypted file's header", onPrevious: false };
  const id = headerKeyId(head);
  const onPrevious = !!keys.previous?.id.equals(id);
  const plainSize = plainSizeOf(probe.total);
  if (plainSize === null) return { kind: "damaged", detail: "the stored file has the wrong length", onPrevious };
  if (!keys.current.id.equals(id) && !onPrevious) {
    return { kind: "unknown-key", fingerprint: storageKeyFingerprint(id) };
  }
  try {
    const opened = openHeader(head, keyFinder(keys), key);
    opened.dataKey.fill(0);
  } catch {
    return { kind: "damaged", detail: "its header doesn't open with the key it names", onPrevious };
  }
  if (!onPrevious) return { kind: "current" };
  return { kind: "previous", total: probe.total, plainSize, etag: probe.etag, headers };
}

async function removeQuietly(store: JobStore, key: string): Promise<void> {
  await store.remove(key).catch(() => {});
}

/** A file on the current key, opened whole: every chunk must open (it is only read). */
async function verifyCurrent(store: JobStore, key: string, ctx: ConvertContext): Promise<FileOutcome> {
  const read = await store.read(key);
  if (read === null || read === "changed") return { kind: "skipped", why: "gone" };
  try {
    await plainHashOf(read, ctx.keys, key, ctx.pace);
    return { kind: "current" };
  } catch (error) {
    if (error instanceof FileOpenError) {
      return { kind: "damaged", detail: "part of it doesn't open (changed or cut off in storage)", onPrevious: false };
    }
    throw error;
  }
}

/** Move one stored file to the current key (the steps at the top of this file). */
export async function convertFile(store: JobStore, key: string, ctx: ConvertContext): Promise<FileOutcome> {
  const { keys } = ctx;
  const found = await classify(store, key, keys);
  if (found.kind === "gone") return { kind: "skipped", why: "gone" };
  if (found.kind === "current" && ctx.verify) return verifyCurrent(store, key, ctx);
  if (found.kind === "current" || found.kind === "damaged" || found.kind === "unknown-key") return found;

  const plain = found.kind === "plain";
  const onPrevious = !plain;
  const pending = pendingKeyFor(key, ctx.runId);
  const fail = (detail: string, keptCopy?: string): FileOutcome => ({ kind: "failed", detail, onPrevious, plain, keptCopy });

  // Step 2: the encrypted copy, from the version step 1 saw.
  const source = await store.read(key, { ifMatch: found.etag });
  if (source === null) return { kind: "skipped", why: "gone" };
  if (source === "changed" || source.total !== found.total || (found.etag && source.etag && source.etag !== found.etag)) {
    if (source !== "changed") await collectQuietly(source);
    return { kind: "skipped", why: "changed" };
  }
  const hash = crypto.createHash("sha256");
  const plainSize = plain ? found.total : found.plainSize;
  const copy = plain
    ? sealHashing(paced(source.body, ctx.pace), keys.current, key, found.total, hash)
    : rewrapHashing(paced(source.body, ctx.pace), keys, key, found.plainSize, hash);
  try {
    await store.write(pending, copy, sealedSize(plainSize), { contentType: found.headers.contentType, metadata: { [PENDING_SOURCE_META]: encodeURIComponent(key) } });
  } catch (error) {
    await removeQuietly(store, pending);
    if (error instanceof FileOpenError) return { kind: "damaged", detail: error.message, onPrevious };
    throw error;
  }
  const plainHash = hash.digest("hex");

  // Step 3: the copy, read back and opened with the current key.
  try {
    const back = await store.read(pending);
    if (!back || back === "changed") throw new Error("the encrypted copy can't be read back");
    const again = await plainHashOf(back, keys, key, ctx.pace);
    if (again !== plainHash) throw new Error("the encrypted copy doesn't match the file");
  } catch (error) {
    await removeQuietly(store, pending);
    if (error instanceof JobStopping) throw error;
    return fail(error instanceof Error ? error.message : String(error));
  }

  // Step 4: replace the original, only if it is still the version that was copied.
  const now = await store.head(key);
  if (!now) {
    await removeQuietly(store, pending);
    return { kind: "skipped", why: "gone" };
  }
  if (now.size !== found.total || (found.etag && now.etag !== found.etag)) {
    await removeQuietly(store, pending);
    return { kind: "skipped", why: "changed" };
  }
  const headers = keptHeaders(found.headers);
  const replaced = await copyPending(store, pending, key, headers, found.etag, ctx);
  if (replaced === "changed") {
    await removeQuietly(store, pending);
    return { kind: "skipped", why: "changed" };
  }

  // Step 5: the replaced file, read back. The verified copy stays until it checks out.
  for (let attempt = 1; attempt <= 2; attempt++) {
    const check = await verifyAt(store, key, keys, plainHash, ctx);
    if (check.ok) {
      await removeQuietly(store, pending);
      return plain ? { kind: "encrypted", plainBytes: plainSize } : { kind: "rewrapped", plainBytes: plainSize };
    }
    if (attempt === 2 || !check.etag) break;
    // Our own write didn't check out: write the verified copy again over exactly that write.
    if ((await copyPending(store, pending, key, headers, check.etag, ctx)) === "changed") break;
  }
  return fail("the replaced file didn't check out; a verified encrypted copy is kept", pending);
}

async function collectQuietly(read: ObjectRead): Promise<void> {
  try {
    (read.body as { destroy?: () => void }).destroy?.();
  } catch {
    // nothing to free
  }
}

async function copyPending(
  store: JobStore,
  pending: string,
  key: string,
  headers: ObjectHeaders,
  ifMatch: string | undefined,
  ctx: ConvertContext,
): Promise<"ok" | "changed"> {
  const raw = await store.read(pending);
  if (!raw || raw === "changed") throw new Error("the verified copy disappeared");
  return store.write(key, paced(raw.body, ctx.pace), raw.total, headers, ifMatch);
}

async function verifyAt(
  store: JobStore,
  key: string,
  keys: JobKeys,
  plainHash: string,
  ctx: ConvertContext,
): Promise<{ ok: boolean; etag?: string }> {
  let etag: string | undefined;
  try {
    const read = await store.read(key);
    if (!read || read === "changed") return { ok: false };
    etag = read.etag;
    const hash = await plainHashOf(read, keys, key, ctx.pace);
    return { ok: hash === plainHash, etag };
  } catch (error) {
    if (error instanceof JobStopping) throw error;
    return { ok: false, etag };
  }
}

export type PendingOutcome = "removed" | "restored" | "kept";

/**
 * A pending copy left by a run that stopped midway (a restart, a crash). It is removed when
 * the file it belongs to is fine: gone (deleted meanwhile), still plain or on the previous
 * key (the next pass does it again), or opening whole with the current key. When the file
 * doesn't open but the copy does, the copy is put back first. Anything else stays for a
 * person to look at.
 */
export async function recoverPending(store: JobStore, pending: string, keys: JobKeys, ctx: ConvertContext): Promise<PendingOutcome> {
  const info = await store.head(pending);
  if (!info) return "removed";
  const encoded = info.metadata?.[PENDING_SOURCE_META];
  if (!encoded) return "kept";
  let key: string;
  try {
    key = decodeURIComponent(encoded);
  } catch {
    return "kept";
  }
  const found = await classify(store, key, keys);
  if (found.kind === "gone" || found.kind === "plain" || found.kind === "previous") {
    await store.remove(pending);
    return "removed";
  }
  if (found.kind === "unknown-key") return "kept";
  // On the current key (or damaged): does it open whole?
  const whole = await store.read(key);
  if (whole && whole !== "changed") {
    try {
      await plainHashOf(whole, keys, key, ctx.pace);
      await store.remove(pending);
      return "removed";
    } catch {
      // the file doesn't open: try the copy
    }
  }
  let copyHash: string;
  try {
    const copy = await store.read(pending);
    if (!copy || copy === "changed") return "kept";
    copyHash = await plainHashOf(copy, keys, key, ctx.pace);
  } catch {
    return "kept";
  }
  const now = await store.head(key);
  if (!now) return "kept";
  const headers = keptHeaders(now);
  if ((await copyPending(store, pending, key, headers, now.etag, ctx)) === "changed") return "kept";
  const check = await verifyAt(store, key, keys, copyHash, ctx);
  if (!check.ok) return "kept";
  await store.remove(pending);
  return "restored";
}
