// apps/web/lib/storage/fileResponse.ts
//
// Every answer whose body is a stored file is built here, and only here
// (fileResponse.guard.test.ts fails for a route that builds its own).
//
// A stored file is safe to open in a browser whatever it holds, because the
// answer always carries:
//
//  - a content type from the server's own table (fileRules.ts), read from the
//    file's first bytes, never the type an uploader stated. A file that is not
//    a plain picture, sound, video or PDF goes out as
//    application/octet-stream;
//  - `X-Content-Type-Options: nosniff`, so the browser keeps to that type;
//  - a `Content-Disposition` that shows pictures, sound, video and PDF in
//    place and saves everything else as a download;
//  - a `Content-Security-Policy` that loads nothing, runs no script and, for
//    everything but PDF, puts the file in a sandbox. A PDF goes without the
//    sandbox word: browsers draw PDFs with a built-in viewer that a sandbox
//    switches off in some of them, and a PDF's own scripting cannot reach the
//    page around it.
//
// Files the server writes itself (logo sizes, export files, the encrypted copy
// of a backup) go through the same function with their fixed type.

import { DOWNLOAD_ONLY_TYPE, FILE_START_BYTES, SHOWN_IN_PLACE_TYPES, servedFileType } from "./fileRules";

/** Files the server writes itself, with the one type each is sent as. */
const SERVER_MADE_TYPES = {
  /** A size of the organization logo, re-encoded by the server when it was uploaded. */
  logo: "image/png",
  /** One file of a data export (a line of JSON per record). */
  "export-file": "application/fhir+ndjson",
  /** A backup encrypted for download. */
  "backup-copy": DOWNLOAD_ONLY_TYPE,
} as const;

export type ServerMadeFile = keyof typeof SERVER_MADE_TYPES;

const BASE_POLICY =
  "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'";

/** For everything but PDF. */
export const FILE_CONTENT_SECURITY_POLICY = `${BASE_POLICY}; sandbox`;
/** For PDF: the same without the sandbox, so the browser's PDF viewer runs. */
export const PDF_CONTENT_SECURITY_POLICY = BASE_POLICY;

export interface StoredFileAnswer {
  /** The name a browser shows or saves the file under. A storage key's last segment will do. */
  fileName: string;
  /** Where the file came from, which decides its type. */
  file:
    | {
        /** A file someone uploaded: typed by its first bytes (see servedFileType). */
        uploaded: { start: Uint8Array | null | undefined; storedType: string | null | undefined };
      }
    | { made: ServerMadeFile };
  /** Byte length of the body, when known. */
  size?: number;
  cacheControl: string;
  /** Headers about the transfer, not the file (Vary, Content-Encoding). They never replace the ones set here. */
  transfer?: Record<string, string>;
  /** The route answers byte ranges of this file (`Accept-Ranges: bytes`). */
  ranges?: boolean;
  /**
   * The body is bytes `start` to `end` (inclusive) of a file of `total` bytes: the answer
   * is 206 with a Content-Range, and `size` is ignored.
   */
  range?: { start: number; end: number; total: number };
}

/** `inline` or `attachment`, with a plain-ASCII name and the full UTF-8 name. */
export function contentDisposition(how: "inline" | "attachment", fileName: string): string {
  const name = fileName.split("/").pop() || "file";
  const asciiName = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${how}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** The headers of a stored file's answer. */
export function storedFileHeaders(answer: StoredFileAnswer): Record<string, string> {
  const served =
    "made" in answer.file
      ? {
          contentType: SERVER_MADE_TYPES[answer.file.made],
          inPlace: SHOWN_IN_PLACE_TYPES.has(SERVER_MADE_TYPES[answer.file.made]),
        }
      : servedFileType({
          start: answer.file.uploaded.start,
          storedType: answer.file.uploaded.storedType,
          name: answer.fileName,
        });

  const headers: Record<string, string> = {
    ...(answer.transfer ?? {}),
    "Content-Type": served.contentType,
    "Content-Disposition": contentDisposition(served.inPlace ? "inline" : "attachment", answer.fileName),
    "Cache-Control": answer.cacheControl,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      served.contentType === "application/pdf" ? PDF_CONTENT_SECURITY_POLICY : FILE_CONTENT_SECURITY_POLICY,
  };
  if (answer.range) {
    headers["Content-Range"] = `bytes ${answer.range.start}-${answer.range.end}/${answer.range.total}`;
    headers["Content-Length"] = String(answer.range.end - answer.range.start + 1);
  } else if (answer.size !== undefined) {
    headers["Content-Length"] = String(answer.size);
  }
  if (answer.ranges || answer.range) headers["Accept-Ranges"] = "bytes";
  return headers;
}

/**
 * The answer that carries a stored file (206 when `answer.range` is set). `body` is null
 * for a HEAD request. Routes never build this answer themselves.
 */
export function storedFileResponse(
  body: ReadableStream<Uint8Array> | Uint8Array | null,
  answer: StoredFileAnswer,
): Response {
  return new Response(body as BodyInit | null, {
    status: answer.range ? 206 : 200,
    headers: storedFileHeaders(answer),
  });
}

/** A byte range past the end of the file: 416, with the file's length. */
export function rangeNotSatisfiable(total: number): Response {
  return new Response(null, {
    status: 416,
    headers: { "Content-Range": `bytes */${total}`, "Accept-Ranges": "bytes", "Cache-Control": "no-store" },
  });
}

/**
 * The first bytes of a stream (for telling the file's type) and a stream that
 * still delivers everything, those bytes included.
 */
export async function readStreamStart(
  stream: ReadableStream<Uint8Array>,
  bytes: number = FILE_START_BYTES,
): Promise<{ start: Uint8Array; body: ReadableStream<Uint8Array> }> {
  const reader = stream.getReader();
  const held: Uint8Array[] = [];
  let have = 0;
  let ended = false;
  while (have < bytes) {
    const { done, value } = await reader.read();
    if (done) {
      ended = true;
      break;
    }
    if (value && value.length > 0) {
      held.push(value);
      have += value.length;
    }
  }

  const start = new Uint8Array(Math.min(have, bytes));
  let filled = 0;
  for (const chunk of held) {
    if (filled >= start.length) break;
    const part = chunk.subarray(0, start.length - filled);
    start.set(part, filled);
    filled += part.length;
  }

  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = held.shift();
      if (next) {
        controller.enqueue(next);
        return;
      }
      if (ended) {
        controller.close();
        return;
      }
      const { done, value } = await reader.read();
      if (done) {
        ended = true;
        controller.close();
      } else {
        controller.enqueue(value);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
  return { start, body };
}
