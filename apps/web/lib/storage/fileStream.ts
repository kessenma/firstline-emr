// apps/web/lib/storage/fileStream.ts
//
// Streams a stored file to a client, whole or as one byte range, with the headers of
// fileResponse.ts. Used by the file link route (app/api/media/file/[ticket]/[name]) and
// the signed-in proxy mode of /api/media/get-signed-url.
//
// Nothing here holds a file in memory: the body is the storage read itself, piped on as
// the client takes it. A range is read from storage as a range, so seeking in a long
// recording reads only the part asked for.

import { rangeNotSatisfiable, readStreamStart, storedFileResponse, type StoredFileAnswer } from "./fileResponse";

export interface ByteRange {
  /** First byte, counted from 0. */
  start: number;
  /** Last byte, inclusive. */
  end: number;
}

export interface StoredObjectReader {
  /** Whether the object exists, its size and the type stored with it. */
  objectExists(key: string): Promise<{ exists: boolean; size: number; contentType?: string }>;
  /** The object's first bytes, for telling its type; null when unreadable. */
  getObjectStart(key: string): Promise<Uint8Array | null>;
  /** The object's bytes (all of them, or `range`), as a stream; null when it doesn't exist. */
  getObjectStream(
    key: string,
    range?: ByteRange,
  ): Promise<{
    body: ReadableStream<Uint8Array>;
    contentType: string | undefined;
    contentLength: number | undefined;
  } | null>;
}

/**
 * The one range a `Range` header asks for in a file of `total` bytes (RFC 9110, 14.1.2).
 * null: answer the whole file (no header, a header this route doesn't read, or several
 * ranges). "unsatisfiable": the range starts past the end.
 */
export function parseRange(header: string | null | undefined, total: number): ByteRange | "unsatisfiable" | null {
  if (!header) return null;
  const match = /^bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header.trim());
  if (!match) return null;
  const [, first, last] = match;
  if (first === "" && last === "") return null;
  if (first === "") {
    const suffix = Number(last);
    if (!Number.isSafeInteger(suffix)) return null;
    if (suffix === 0 || total === 0) return "unsatisfiable";
    return { start: Math.max(total - suffix, 0), end: total - 1 };
  }
  const start = Number(first);
  if (!Number.isSafeInteger(start)) return null;
  if (last !== "") {
    const end = Number(last);
    if (!Number.isSafeInteger(end) || end < start) return null;
    if (start >= total) return "unsatisfiable";
    return { start, end: Math.min(end, total - 1) };
  }
  if (start >= total) return "unsatisfiable";
  return { start, end: total - 1 };
}

function fileNameOf(key: string): string {
  return key.split("/").pop() || "file";
}

/**
 * The answer for a GET or HEAD of the stored file at `key`: 200 with the whole file, 206
 * with the range asked for, or 416 for a range past its end. Null when the file doesn't
 * exist (the caller answers that in its own words).
 */
export async function answerStoredFile(
  reader: StoredObjectReader,
  key: string,
  request: Request,
  rules: { cacheControl: string },
): Promise<Response | null> {
  const { cacheControl } = rules;
  const fileName = fileNameOf(key);
  const answer = (
    start: Uint8Array | null,
    storedType: string | undefined,
    extra: Partial<StoredFileAnswer>,
  ): StoredFileAnswer => ({
    fileName,
    file: { uploaded: { start, storedType } },
    cacheControl,
    ranges: true,
    ...extra,
  });

  if (request.method.toUpperCase() === "HEAD") {
    const head = await reader.objectExists(key);
    if (!head.exists) return null;
    const start = await reader.getObjectStart(key).catch(() => null);
    return storedFileResponse(null, answer(start, head.contentType, { size: head.size }));
  }

  // If-Range carries a validator this route never hands out, so such a request gets the
  // whole file, as RFC 9110 asks when the validator doesn't match.
  const rangeHeader = request.headers.has("if-range") ? null : request.headers.get("range");
  if (rangeHeader) {
    const head = await reader.objectExists(key);
    if (!head.exists) return null;
    const range = parseRange(rangeHeader, head.size);
    if (range === "unsatisfiable") return rangeNotSatisfiable(head.size);
    if (range) {
      const start = await reader.getObjectStart(key).catch(() => null);
      const object = await reader.getObjectStream(key, range);
      if (!object) return null;
      return storedFileResponse(
        object.body,
        answer(start, head.contentType, { range: { ...range, total: head.size } }),
      );
    }
  }

  const object = await reader.getObjectStream(key);
  if (!object) return null;
  const { start, body } = await readStreamStart(object.body);
  return storedFileResponse(body, answer(start, object.contentType, { size: object.contentLength }));
}
