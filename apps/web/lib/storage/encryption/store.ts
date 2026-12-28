// apps/web/lib/storage/encryption/store.ts
//
// What the background job (job.ts) needs from object storage, as stored bytes: list a
// folder page by page, read an object or a range of it, write one, remove one. Reads and
// writes name the object version they expect (an ETag), so the job never replaces a file
// that someone else wrote after the job read it. s3Store.ts is the real one; the tests
// use an in-memory one.

export interface StoredObject {
  key: string;
  /** Stored size in bytes. */
  size: number;
  lastModified?: Date;
}

/** Headers a stored object keeps when the job writes it again. */
export interface ObjectHeaders {
  contentType?: string;
  contentDisposition?: string;
  cacheControl?: string;
  contentEncoding?: string;
  contentLanguage?: string;
  /** User metadata, keys in lower case (as S3 returns them). */
  metadata?: Record<string, string>;
}

export interface ObjectRead extends ObjectHeaders {
  body: AsyncIterable<Uint8Array>;
  etag?: string;
  /** Bytes `body` yields. */
  length: number;
  /** The whole object's stored size. */
  total: number;
}

export interface ObjectHead extends ObjectHeaders {
  etag?: string;
  size: number;
}

export interface JobStore {
  /** One page of keys under `prefix`, in key order, after `startAfter`. */
  listPage(prefix: string, startAfter?: string): Promise<{ objects: StoredObject[]; more: boolean }>;
  /** Null when the object doesn't exist. */
  head(key: string): Promise<ObjectHead | null>;
  /**
   * The object, or stored bytes `range.start` to `range.end` (inclusive) of it. Null when
   * it doesn't exist; "changed" when `ifMatch` no longer names it. A range of an empty
   * object reads as zero bytes.
   */
  read(key: string, opts?: { range?: { start: number; end: number }; ifMatch?: string }): Promise<ObjectRead | null | "changed">;
  /**
   * Store exactly `length` bytes at `key`. With `ifMatch`, only over that version of the
   * object ("changed" when it is gone or was replaced).
   */
  write(key: string, body: AsyncIterable<Uint8Array>, length: number, headers: ObjectHeaders, ifMatch?: string): Promise<"ok" | "changed">;
  remove(key: string): Promise<void>;
}

/** Read a whole (small) object body into memory. */
export async function collect(body: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const part of body) parts.push(Buffer.from(part.buffer, part.byteOffset, part.byteLength));
  return Buffer.concat(parts);
}
