// apps/web/lib/storage/encryption/memoryStore.ts
//
// An in-memory bucket with the JobStore shape (store.ts), for the background job's tests:
// ETags change on every write, If-Match is honoured, a range of an empty object reads as
// nothing, and a write whose body fails stores nothing (as S3 does). Hooks let a test
// change bytes on their way in, or act between two steps of the job.

import type { JobStore, ObjectHead, ObjectHeaders, ObjectRead, StoredObject } from "./store";

interface Entry {
  body: Buffer;
  etag: string;
  headers: ObjectHeaders;
  lastModified: Date;
}

export class MemoryStore implements JobStore {
  readonly objects = new Map<string, Entry>();
  private writes = 0;
  /** Keys written, in order (a test reads which steps ran). */
  readonly written: string[] = [];
  readonly removed: string[] = [];
  /** Called with each body before it is stored; may return other bytes (damage on the way). */
  beforeWrite: ((key: string, body: Buffer) => Buffer | void) | null = null;
  /** Called before each read of a whole object (a test can change the bucket in between). */
  beforeRead: ((key: string) => void) | null = null;
  pageSize = 3;
  now: () => Date = () => new Date();

  put(key: string, body: Buffer, headers: ObjectHeaders = {}, lastModified?: Date): void {
    this.writes += 1;
    this.objects.set(key, { body, etag: `"e${this.writes}"`, headers, lastModified: lastModified ?? this.now() });
  }

  get(key: string): Buffer | undefined {
    return this.objects.get(key)?.body;
  }

  async listPage(prefix: string, startAfter?: string): Promise<{ objects: StoredObject[]; more: boolean }> {
    const keys = [...this.objects.keys()].filter((k) => k.startsWith(prefix) && (!startAfter || k > startAfter)).sort();
    const page = keys.slice(0, this.pageSize);
    return {
      objects: page.map((key) => {
        const o = this.objects.get(key)!;
        return { key, size: o.body.length, lastModified: o.lastModified };
      }),
      more: keys.length > page.length,
    };
  }

  async head(key: string): Promise<ObjectHead | null> {
    const o = this.objects.get(key);
    return o ? { ...o.headers, etag: o.etag, size: o.body.length } : null;
  }

  async read(
    key: string,
    opts: { range?: { start: number; end: number }; ifMatch?: string } = {},
  ): Promise<ObjectRead | null | "changed"> {
    if (!opts.range) this.beforeRead?.(key);
    const o = this.objects.get(key);
    if (!o) return null;
    if (opts.ifMatch && opts.ifMatch !== o.etag) return "changed";
    let bytes = o.body;
    if (opts.range) {
      if (o.body.length === 0) bytes = Buffer.alloc(0);
      else bytes = o.body.subarray(opts.range.start, Math.min(opts.range.end, o.body.length - 1) + 1);
    }
    return { ...o.headers, body: pieces(bytes), etag: o.etag, length: bytes.length, total: o.body.length };
  }

  async write(
    key: string,
    body: AsyncIterable<Uint8Array>,
    length: number,
    headers: ObjectHeaders,
    ifMatch?: string,
  ): Promise<"ok" | "changed"> {
    const parts: Buffer[] = [];
    for await (const p of body) parts.push(Buffer.from(p));
    let bytes: Buffer = Buffer.concat(parts);
    if (bytes.length !== length) throw new Error(`stated ${length} bytes, sent ${bytes.length}`);
    if (ifMatch !== undefined) {
      const o = this.objects.get(key);
      if (!o || o.etag !== ifMatch) return "changed";
    }
    bytes = this.beforeWrite?.(key, bytes) ?? bytes;
    this.put(key, bytes, headers);
    this.written.push(key);
    return "ok";
  }

  async remove(key: string): Promise<void> {
    this.objects.delete(key);
    this.removed.push(key);
  }
}

/** Uneven pieces, so readers meet chunk edges anywhere. */
const PIECE_SIZES = [1, 777, 50_000, 65_539, 13, 4096, 31_000];
async function* pieces(bytes: Buffer): AsyncGenerator<Uint8Array> {
  for (let i = 0, n = 0; i < bytes.length; n++) {
    const size = PIECE_SIZES[n % PIECE_SIZES.length];
    yield bytes.subarray(i, i + size);
    i += size;
  }
}
