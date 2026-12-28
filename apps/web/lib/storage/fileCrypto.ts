// apps/web/lib/storage/fileCrypto.ts
//
// The format every stored file is written in (docs/features/stored-data-encryption/plan.md,
// D1, D2 and "File format"). The notifications server writes and reads the same format
// (apps/notifications-server/filecrypto); fileCrypto.cross.test.ts checks that each side
// opens what the other wrote.
//
//   header (80 bytes)
//     magic "FLE1" | version 1 | key id (8)
//     | wrapped data key: nonce (12) | AES-256-GCM(server key, data key) (32) | tag (16)
//     | nonce prefix (7)
//   chunks
//     AES-256-GCM(data key, nonce = prefix | chunk number (4, big-endian) | last (1),
//                 associated data = the object's path) of 64 KiB of the file, + tag (16)
//
// Each file has its own random data key, wrapped by the server's key (storageKey.ts).
// The wrap's associated data is the header's first 13 bytes, so the key id can't be
// swapped. The last chunk is marked, so chunks can't be dropped, reordered or cut off;
// the path is bound in, so a file can't be moved to another path. A file of exactly
// n * 64 KiB ends with a full chunk marked last; an empty file is one empty last chunk.
//
// Nothing here holds more than one chunk at a time: FileSealer seals as bytes arrive,
// and openChunks decrypts only the chunks a byte range needs.

import crypto from "node:crypto";

export const FILE_MAGIC = Buffer.from("FLE1", "ascii");
export const FILE_FORMAT_VERSION = 1;
export const KEY_ID_BYTES = 8;
const NONCE_BYTES = 12;
const KEY_BYTES = 32;
const TAG_BYTES = 16;
const PREFIX_BYTES = 7;
/** Plain bytes per chunk. */
export const CHUNK_BYTES = 64 * 1024;
/** A full chunk as stored: the plain bytes plus the tag. */
export const SEALED_CHUNK_BYTES = CHUNK_BYTES + TAG_BYTES;
const WRAP_AAD_BYTES = FILE_MAGIC.length + 1 + KEY_ID_BYTES;
export const HEADER_BYTES = WRAP_AAD_BYTES + NONCE_BYTES + KEY_BYTES + TAG_BYTES + PREFIX_BYTES;

/**
 * Object metadata every encrypted object is stored with, so a HEAD can tell its plain size
 * without reading it. The header is what decides; this is only the hint for sizes.
 */
export const ENCRYPTED_METADATA_KEY = "firstline-encryption";
export const ENCRYPTED_METADATA_VALUE = "fle1";

/** A key that wraps data keys: the server's key, with the id its files name it by. */
export interface WrappingKey {
  id: Buffer;
  key: Buffer;
}

/** Why a stored file could not be opened. */
export class FileOpenError extends Error {
  constructor(
    readonly reason: "unknown-key" | "damaged",
    message: string,
  ) {
    super(message);
    this.name = "FileOpenError";
  }
}

/** The id a file names its wrapping key by: the first 8 bytes of HMAC-SHA256(key, label). */
export function wrappingKeyId(key: Buffer): Buffer {
  return crypto.createHmac("sha256", key).update("firstline storage key id").digest().subarray(0, KEY_ID_BYTES);
}

/** Stored size of a file of `plainSize` bytes. */
export function sealedSize(plainSize: number): number {
  const chunks = Math.max(1, Math.ceil(plainSize / CHUNK_BYTES));
  return HEADER_BYTES + plainSize + chunks * TAG_BYTES;
}

/** Number of chunks in a file of `plainSize` bytes. */
export function chunkCount(plainSize: number): number {
  return Math.max(1, Math.ceil(plainSize / CHUNK_BYTES));
}

/** Plain size of a stored object of `storedSize` bytes, or null when no file has that size. */
export function plainSizeOf(storedSize: number): number | null {
  const body = storedSize - HEADER_BYTES;
  if (!Number.isSafeInteger(body) || body < TAG_BYTES) return null;
  const chunks = Math.ceil(body / SEALED_CHUNK_BYTES);
  const plain = body - chunks * TAG_BYTES;
  return plain >= 0 && sealedSize(plain) === storedSize ? plain : null;
}

/** Whether these first bytes of an object are the start of an encrypted file. */
export function isSealedStart(start: Uint8Array | null | undefined): boolean {
  if (!start || start.length < FILE_MAGIC.length + 1) return false;
  for (let i = 0; i < FILE_MAGIC.length; i++) if (start[i] !== FILE_MAGIC[i]) return false;
  return start[FILE_MAGIC.length] === FILE_FORMAT_VERSION;
}

/** Whether stored metadata (keys as S3 returns them, lower case) marks an encrypted object. */
export function isSealedMetadata(metadata: Record<string, string> | undefined): boolean {
  return metadata?.[ENCRYPTED_METADATA_KEY] === ENCRYPTED_METADATA_VALUE;
}

function chunkNonce(prefix: Buffer, index: number, last: boolean): Buffer {
  const nonce = Buffer.alloc(NONCE_BYTES);
  prefix.copy(nonce, 0);
  nonce.writeUInt32BE(index, PREFIX_BYTES);
  nonce[NONCE_BYTES - 1] = last ? 1 : 0;
  return nonce;
}

function checkIndex(index: number): void {
  if (!Number.isInteger(index) || index < 0 || index > 0xffffffff) {
    throw new Error("A file can have at most 2^32 chunks");
  }
}

/**
 * Seals one file as its bytes arrive. Every call returns the stored bytes ready so far
 * (the first output starts with the header); `finish()` returns the rest. A full chunk is
 * held back until more bytes arrive, because only then is it known not to be the last.
 */
export class FileSealer {
  private readonly dataKey: Buffer;
  private readonly prefix: Buffer;
  private readonly aad: Buffer;
  private readonly buffer = Buffer.allocUnsafe(CHUNK_BYTES);
  private fill = 0;
  private index = 0;
  private header: Buffer | null;
  private finished = false;
  /** Plain bytes taken so far. */
  plainBytes = 0;

  constructor(wrapping: WrappingKey, path: string) {
    if (wrapping.key.length !== KEY_BYTES || wrapping.id.length !== KEY_ID_BYTES) {
      throw new Error("A storage key is 32 bytes with an 8-byte id");
    }
    this.dataKey = crypto.randomBytes(KEY_BYTES);
    this.prefix = crypto.randomBytes(PREFIX_BYTES);
    this.aad = Buffer.from(path, "utf8");

    const wrapAad = Buffer.concat([FILE_MAGIC, Buffer.from([FILE_FORMAT_VERSION]), wrapping.id]);
    const wrapNonce = crypto.randomBytes(NONCE_BYTES);
    const wrap = crypto.createCipheriv("aes-256-gcm", wrapping.key, wrapNonce);
    wrap.setAAD(wrapAad);
    const wrapped = Buffer.concat([wrap.update(this.dataKey), wrap.final()]);
    this.header = Buffer.concat([wrapAad, wrapNonce, wrapped, wrap.getAuthTag(), this.prefix]);
  }

  push(bytes: Uint8Array): Buffer[] {
    if (this.finished) throw new Error("This file is already sealed");
    const out = this.takeHeader();
    let offset = 0;
    while (offset < bytes.length) {
      if (this.fill === CHUNK_BYTES) {
        out.push(this.seal(this.buffer, false));
        this.fill = 0;
      }
      const take = Math.min(CHUNK_BYTES - this.fill, bytes.length - offset);
      this.buffer.set(bytes.subarray(offset, offset + take), this.fill);
      this.fill += take;
      offset += take;
    }
    this.plainBytes += bytes.length;
    return out;
  }

  finish(): Buffer[] {
    if (this.finished) throw new Error("This file is already sealed");
    const out = this.takeHeader();
    out.push(this.seal(this.buffer.subarray(0, this.fill), true));
    this.finished = true;
    this.dataKey.fill(0);
    return out;
  }

  private takeHeader(): Buffer[] {
    if (!this.header) return [];
    const header = this.header;
    this.header = null;
    return [header];
  }

  private seal(plain: Uint8Array, last: boolean): Buffer {
    checkIndex(this.index);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.dataKey, chunkNonce(this.prefix, this.index, last));
    cipher.setAAD(this.aad);
    const sealed = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    this.index += 1;
    return sealed;
  }
}

/** A whole file in memory, sealed (for callers that already hold it whole). */
export function sealBuffer(plain: Uint8Array, wrapping: WrappingKey, path: string): Buffer {
  const sealer = new FileSealer(wrapping, path);
  return Buffer.concat([...sealer.push(plain), ...sealer.finish()]);
}

/** A stream of plain bytes, sealed as it is read. */
export async function* sealStream(
  source: AsyncIterable<Uint8Array>,
  wrapping: WrappingKey,
  path: string,
): AsyncGenerator<Buffer> {
  const sealer = new FileSealer(wrapping, path);
  for await (const bytes of source) yield* sealer.push(bytes);
  yield* sealer.finish();
}

/** A file whose header has been read: its data key, ready to open chunks. */
export interface OpenedFile {
  dataKey: Buffer;
  prefix: Buffer;
  keyId: Buffer;
  aad: Buffer;
}

/** The key id a header names, without opening it. */
export function headerKeyId(header: Uint8Array): Buffer {
  if (header.length < HEADER_BYTES || !isSealedStart(header)) {
    throw new FileOpenError("damaged", "Not the start of an encrypted file");
  }
  return Buffer.from(header.subarray(FILE_MAGIC.length + 1, WRAP_AAD_BYTES));
}

/** Read a file's header with whichever loaded key it names. */
export function openHeader(
  header: Uint8Array,
  findKey: (id: Buffer) => Buffer | null,
  path: string,
): OpenedFile {
  const keyId = headerKeyId(header);
  const key = findKey(keyId);
  if (!key) {
    throw new FileOpenError("unknown-key", "This file was encrypted with a storage key this server doesn't have");
  }
  let at = WRAP_AAD_BYTES;
  const wrapNonce = header.subarray(at, (at += NONCE_BYTES));
  const wrapped = header.subarray(at, (at += KEY_BYTES));
  const tag = header.subarray(at, (at += TAG_BYTES));
  const prefix = Buffer.from(header.subarray(at, (at += PREFIX_BYTES)));
  try {
    const unwrap = crypto.createDecipheriv("aes-256-gcm", key, wrapNonce);
    unwrap.setAAD(header.subarray(0, WRAP_AAD_BYTES));
    unwrap.setAuthTag(tag);
    const dataKey = Buffer.concat([unwrap.update(wrapped), unwrap.final()]);
    return { dataKey, prefix, keyId, aad: Buffer.from(path, "utf8") };
  } catch {
    throw new FileOpenError("damaged", "The storage key does not open this file");
  }
}

/**
 * The same file's header with its data key wrapped by `wrapping` instead (key rotation,
 * plan D6). The chunks stay as they are: only the header changes, so a file opened with
 * the old header and one opened with the new one give the same bytes. Throws
 * FileOpenError when no loaded key opens the old header.
 */
export function rewrapHeader(
  header: Uint8Array,
  findKey: (id: Buffer) => Buffer | null,
  path: string,
  wrapping: WrappingKey,
): Buffer {
  if (wrapping.key.length !== KEY_BYTES || wrapping.id.length !== KEY_ID_BYTES) {
    throw new Error("A storage key is 32 bytes with an 8-byte id");
  }
  const opened = openHeader(header, findKey, path);
  try {
    const wrapAad = Buffer.concat([FILE_MAGIC, Buffer.from([FILE_FORMAT_VERSION]), wrapping.id]);
    const wrapNonce = crypto.randomBytes(NONCE_BYTES);
    const wrap = crypto.createCipheriv("aes-256-gcm", wrapping.key, wrapNonce);
    wrap.setAAD(wrapAad);
    const wrapped = Buffer.concat([wrap.update(opened.dataKey), wrap.final()]);
    return Buffer.concat([wrapAad, wrapNonce, wrapped, wrap.getAuthTag(), opened.prefix]);
  } finally {
    opened.dataKey.fill(0);
  }
}

/**
 * Opens a whole stored file as its bytes arrive (after the header), for callers that pass
 * the stored bytes on and need the plain bytes beside them (the background job hashes
 * them). Holds at most one chunk. `finish()` throws when the file ended early.
 */
export class ChunkOpener {
  private readonly plan: ChunkPlan;
  private index = 0;
  private unit: Buffer;
  private fill = 0;
  private readonly sealedTotal: number;

  constructor(
    private readonly file: OpenedFile,
    plainSize: number,
  ) {
    this.plan = planRange(plainSize);
    this.sealedTotal = sealedSize(plainSize);
    this.unit = Buffer.allocUnsafe(this.unitLength(0));
  }

  private unitLength(i: number): number {
    return i === this.plan.finalChunk ? this.sealedTotal - HEADER_BYTES - i * SEALED_CHUNK_BYTES : SEALED_CHUNK_BYTES;
  }

  /** Stored bytes in, plain bytes out (whole chunks only). */
  push(bytes: Uint8Array): Buffer[] {
    const out: Buffer[] = [];
    let offset = 0;
    while (offset < bytes.length) {
      if (this.index > this.plan.finalChunk) throw new FileOpenError("damaged", "The stored file is longer than it should be");
      const take = Math.min(this.unit.length - this.fill, bytes.length - offset);
      this.unit.set(bytes.subarray(offset, offset + take), this.fill);
      this.fill += take;
      offset += take;
      if (this.fill === this.unit.length) {
        out.push(openChunk(this.file, this.index, this.index === this.plan.finalChunk, this.unit));
        this.index += 1;
        this.fill = 0;
        if (this.index <= this.plan.finalChunk) this.unit = Buffer.allocUnsafe(this.unitLength(this.index));
      }
    }
    return out;
  }

  finish(): void {
    if (this.index <= this.plan.finalChunk) throw new FileOpenError("damaged", "The stored file ends early");
  }
}

/** Decrypt chunk `index` (its stored bytes, tag included). */
export function openChunk(file: OpenedFile, index: number, last: boolean, sealed: Uint8Array): Buffer {
  checkIndex(index);
  if (sealed.length < TAG_BYTES || sealed.length > SEALED_CHUNK_BYTES || (!last && sealed.length !== SEALED_CHUNK_BYTES)) {
    throw new FileOpenError("damaged", "A chunk of this file has the wrong length");
  }
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", file.dataKey, chunkNonce(file.prefix, index, last));
    decipher.setAAD(file.aad);
    decipher.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES));
    return Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - TAG_BYTES)), decipher.final()]);
  } catch {
    throw new FileOpenError("damaged", "A chunk of this file is damaged or belongs to another file");
  }
}

/** Which stored bytes a plain byte range needs. `end` is inclusive. */
export interface ChunkPlan {
  plainSize: number;
  /** Plain range asked for; `take` is 0 for an empty range. */
  start: number;
  take: number;
  firstChunk: number;
  lastChunk: number;
  /** The file's last chunk (the one marked last). */
  finalChunk: number;
  /** Stored bytes to read: [storedStart, storedEnd). */
  storedStart: number;
  storedEnd: number;
}

export function planRange(plainSize: number, start = 0, end = plainSize - 1): ChunkPlan {
  const finalChunk = chunkCount(plainSize) - 1;
  const take = plainSize === 0 || end < start ? 0 : Math.min(end, plainSize - 1) - start + 1;
  if (start < 0 || (take > 0 && start >= plainSize)) throw new RangeError("Range outside the file");
  // An empty file (or range) still reads one chunk, so the file is checked.
  const firstChunk = take === 0 ? Math.min(Math.floor(start / CHUNK_BYTES), finalChunk) : Math.floor(start / CHUNK_BYTES);
  const lastChunk = take === 0 ? firstChunk : Math.floor((start + take - 1) / CHUNK_BYTES);
  return {
    plainSize,
    start,
    take,
    firstChunk,
    lastChunk,
    finalChunk,
    storedStart: HEADER_BYTES + firstChunk * SEALED_CHUNK_BYTES,
    storedEnd: Math.min(HEADER_BYTES + (lastChunk + 1) * SEALED_CHUNK_BYTES, sealedSize(plainSize)),
  };
}

/**
 * Decrypt the stored bytes `plan` names (read from `source`, which starts at
 * `plan.storedStart`) and yield the plain range, one chunk at a time.
 */
export async function* openChunks(
  file: OpenedFile,
  source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
  plan: ChunkPlan,
): AsyncGenerator<Buffer> {
  const sealedTotal = sealedSize(plan.plainSize);
  let index = plan.firstChunk;
  let skip = plan.start - plan.firstChunk * CHUNK_BYTES;
  let left = plan.take;
  const unitLength = (i: number) =>
    i === plan.finalChunk ? sealedTotal - HEADER_BYTES - i * SEALED_CHUNK_BYTES : SEALED_CHUNK_BYTES;
  let unit = Buffer.allocUnsafe(unitLength(index));
  let fill = 0;

  const release = (): Buffer | null => {
    const plain = openChunk(file, index, index === plan.finalChunk, unit);
    const from = Math.max(0, skip);
    skip = 0;
    const piece = plain.subarray(from, Math.min(plain.length, from + left));
    left -= piece.length;
    index += 1;
    return piece.length > 0 ? piece : null;
  };

  for await (const bytes of source) {
    let offset = 0;
    while (offset < bytes.length) {
      if (index > plan.lastChunk) throw new FileOpenError("damaged", "More stored bytes than the range needs");
      const take = Math.min(unit.length - fill, bytes.length - offset);
      unit.set(bytes.subarray(offset, offset + take), fill);
      fill += take;
      offset += take;
      if (fill === unit.length) {
        const piece = release();
        if (piece) yield piece;
        if (index <= plan.lastChunk) unit = Buffer.allocUnsafe(unitLength(index));
        fill = 0;
      }
    }
  }
  if (index <= plan.lastChunk) throw new FileOpenError("damaged", "The stored file ends early");
}

/** A whole encrypted file in memory, opened (for small files read whole). */
export function openBuffer(stored: Uint8Array, findKey: (id: Buffer) => Buffer | null, path: string): Buffer {
  const plainSize = plainSizeOf(stored.length);
  if (plainSize === null) throw new FileOpenError("damaged", "The stored file has the wrong length");
  const file = openHeader(stored.subarray(0, HEADER_BYTES), findKey, path);
  const plan = planRange(plainSize);
  const out = Buffer.allocUnsafe(plainSize);
  let at = 0;
  for (let i = 0; i <= plan.finalChunk; i++) {
    const from = HEADER_BYTES + i * SEALED_CHUNK_BYTES;
    const to = Math.min(from + SEALED_CHUNK_BYTES, stored.length);
    const plain = openChunk(file, i, i === plan.finalChunk, stored.subarray(from, to));
    plain.copy(out, at);
    at += plain.length;
  }
  return out;
}
