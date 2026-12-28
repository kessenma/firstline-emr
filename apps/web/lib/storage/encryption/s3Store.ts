// apps/web/lib/storage/encryption/s3Store.ts
//
// The background job's view of the bucket (store.ts), on the same S3 settings as the
// storage service. Stored bytes only: no encryption happens here. Reads use a client that
// leaves out the SDK's whole-object checksum stream, which would read ahead of a slow
// reader and hold a large file in memory (storage-service.ts, streamClient()); the job
// checks every file it writes itself (the hash of its plain bytes and the encryption tags).

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import { s3ClientConfig } from "../storage-service";
import type { JobStore, ObjectHead, ObjectHeaders, ObjectRead, StoredObject } from "./store";

function statusOf(error: unknown): number | undefined {
  return (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
}

function nameOf(error: unknown): string | undefined {
  return (error as { name?: string })?.name;
}

function isMissing(error: unknown): boolean {
  const name = nameOf(error);
  return name === "NoSuchKey" || name === "NotFound" || statusOf(error) === 404;
}

/** A condition (If-Match) that no longer holds: the object was replaced or removed. */
function isChanged(error: unknown): boolean {
  const name = nameOf(error);
  const status = statusOf(error);
  return status === 412 || status === 409 || name === "PreconditionFailed" || name === "ConditionalRequestConflict";
}

function totalFromContentRange(value: string | undefined): number | null {
  const match = value ? /\/(\d+)\s*$/.exec(value) : null;
  return match ? Number(match[1]) : null;
}

async function* nothing(): AsyncGenerator<Uint8Array> {}

function headersOf(res: {
  ContentType?: string;
  ContentDisposition?: string;
  CacheControl?: string;
  ContentEncoding?: string;
  ContentLanguage?: string;
  Metadata?: Record<string, string>;
}): ObjectHeaders {
  return {
    contentType: res.ContentType,
    contentDisposition: res.ContentDisposition,
    cacheControl: res.CacheControl,
    contentEncoding: res.ContentEncoding,
    contentLanguage: res.ContentLanguage,
    metadata: res.Metadata,
  };
}

export class S3JobStore implements JobStore {
  private readonly client: S3Client;
  private readonly reader: S3Client;

  constructor(private readonly bucket: string = process.env.OBJECT_STORAGE_BUCKET ?? "") {
    this.client = new S3Client(s3ClientConfig());
    this.reader = new S3Client({ ...s3ClientConfig(), responseChecksumValidation: "WHEN_REQUIRED" });
  }

  async listPage(prefix: string, startAfter?: string): Promise<{ objects: StoredObject[]; more: boolean }> {
    const res = await this.client.send(
      new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, StartAfter: startAfter, MaxKeys: 1000 }),
    );
    const objects = (res.Contents ?? [])
      .filter((o) => !!o.Key)
      .map((o) => ({ key: o.Key!, size: o.Size ?? 0, lastModified: o.LastModified }));
    return { objects, more: !!res.IsTruncated };
  }

  async head(key: string): Promise<ObjectHead | null> {
    try {
      const res = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { ...headersOf(res), etag: res.ETag, size: res.ContentLength ?? 0 };
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async read(
    key: string,
    opts: { range?: { start: number; end: number }; ifMatch?: string } = {},
  ): Promise<ObjectRead | null | "changed"> {
    const range = opts.range ? `bytes=${opts.range.start}-${opts.range.end}` : undefined;
    let res;
    try {
      res = await this.reader.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: range, IfMatch: opts.ifMatch }),
      );
    } catch (error) {
      if (isMissing(error)) return null;
      if (isChanged(error)) return "changed";
      // A range of an empty object.
      if (range && statusOf(error) === 416) {
        const head = await this.head(key);
        if (!head) return null;
        if (head.size === 0) return { ...head, body: nothing(), length: 0, total: 0 };
      }
      throw error;
    }
    if (!res.Body) throw new Error(`Object has no body: ${key}`);
    const length = res.ContentLength ?? 0;
    const total = range ? (totalFromContentRange(res.ContentRange) ?? length) : length;
    return {
      ...headersOf(res),
      body: res.Body as unknown as AsyncIterable<Uint8Array>,
      etag: res.ETag,
      length,
      total,
    };
  }

  async write(
    key: string,
    body: AsyncIterable<Uint8Array>,
    length: number,
    headers: ObjectHeaders,
    ifMatch?: string,
  ): Promise<"ok" | "changed"> {
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: Readable.from(body, { objectMode: false }),
          ContentLength: length,
          ContentType: headers.contentType,
          ContentDisposition: headers.contentDisposition,
          CacheControl: headers.cacheControl,
          ContentEncoding: headers.contentEncoding,
          ContentLanguage: headers.contentLanguage,
          Metadata: headers.metadata,
          IfMatch: ifMatch,
        }),
      );
      return "ok";
    } catch (error) {
      if (ifMatch && (isChanged(error) || isMissing(error))) return "changed";
      throw error;
    }
  }

  async remove(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
