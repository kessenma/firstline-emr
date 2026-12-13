// lib/fhir/import/parse.ts
//
// Reads an uploaded import file — a FHIR Bundle, NDJSON (bulk export output), a gzip of NDJSON,
// or a zip of NDJSON / JSON files — and hands each resource to a callback, one at a time, so a
// big export never sits in memory. NDJSON is streamed line by line; a Bundle (one JSON document)
// is read whole, up to `maxBundleBytes`.
//
// Limits (IMPORT_LIMITS in jobs/api.ts): file size, number of files in a zip and total
// unzipped size; the unzipped size is counted on the bytes actually inflated, so a zip that lies
// about its sizes is still stopped. Messages are content-free: they never quote the file.

import { createReadStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { createGunzip } from "node:zlib";
import type { FhirResource } from "fhir/r4";
import { IMPORT_LIMITS } from "../jobs/api";
import { readBundle } from "../bundle";
import {
  isZip,
  listZipEntries,
  openZipEntry,
  ZipError,
  type ByteSource,
} from "./zip";

export interface ParseLimits {
  maxFileBytes: number;
  maxUnzippedBytes: number;
  maxFilesInZip: number;
  /** Largest single JSON document (a Bundle, or one NDJSON line). */
  maxBundleBytes: number;
}

export const DEFAULT_PARSE_LIMITS: ParseLimits = {
  ...IMPORT_LIMITS,
  maxBundleBytes: 64 * 1024 * 1024,
};

export type ImportFileErrorCode =
  | "too_large"
  | "unzipped_too_large"
  | "too_many_files"
  | "not_json"
  | "bad_zip"
  | "bundle_too_large"
  | "empty";

const ERROR_MESSAGES: Record<ImportFileErrorCode, string> = {
  too_large: "The file is larger than the upload limit.",
  unzipped_too_large: "The zip unpacks to more than the limit allows.",
  too_many_files: "The zip holds more files than the limit allows.",
  not_json: "The file isn't FHIR JSON or NDJSON.",
  bad_zip: "The zip file can't be read.",
  bundle_too_large:
    "A single JSON document in the file is too large; export it as NDJSON instead.",
  empty: "The file holds no FHIR resources.",
};

/** A file the import refuses. `message` is content-free and fit to show an admin. */
export class ImportFileError extends Error {
  constructor(
    public readonly code: ImportFileErrorCode,
    message: string = ERROR_MESSAGES[code],
  ) {
    super(message);
    this.name = "ImportFileError";
  }
}

export interface ParseIssue {
  /** Zip entry name, or null for the file itself. */
  file: string | null;
  /** 1-based line for NDJSON, entry index for a Bundle, 0 for a whole file. */
  at: number;
  code: "not_json" | "not_resource" | "skipped_file" | "entry_problem";
  message: string;
}

export interface ParseSummary {
  format: "json" | "ndjson" | "gzip" | "zip";
  /** Files read (1, or the zip entries read). */
  files: number;
  resources: number;
  bytes: number;
  unzippedBytes: number;
  /** First issues (capped at MAX_ISSUES); `issueCount` has the total. */
  issues: ParseIssue[];
  issueCount: number;
}

export type ResourceHandler = (
  resource: FhirResource,
  file: string | null,
) => void | Promise<void>;

const MAX_ISSUES = 100;
const JSON_NAME = /\.(ndjson|jsonl|json)$/i;

// ── Byte sources ─────────────────────────────────────────────────────────────────────────────

export function bufferSource(buffer: Uint8Array): ByteSource {
  const buf = Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  return {
    size: buf.length,
    read: async (start, length) => buf.subarray(start, start + length),
    stream: (start, end) => Readable.from([buf.subarray(start, end)]),
  };
}

export async function fileSource(path: string): Promise<ByteSource> {
  const { size } = await stat(path);
  return {
    size,
    async read(start, length) {
      const handle = await open(path, "r");
      try {
        const out = Buffer.alloc(length);
        const { bytesRead } = await handle.read(out, 0, length, start);
        return out.subarray(0, bytesRead);
      } finally {
        await handle.close();
      }
    },
    stream: (start, end) =>
      end > start
        ? createReadStream(path, { start, end: end - 1 })
        : Readable.from([]),
  };
}

// ── Streams ──────────────────────────────────────────────────────────────────────────────────

/** Passes bytes through and fails once more than `limit` (shared across entries) went by. */
function byteCounter(state: { total: number }, limit: number): Transform {
  return new Transform({
    transform(chunk: Buffer, _enc, done) {
      state.total += chunk.length;
      if (state.total > limit) done(new ImportFileError("unzipped_too_large"));
      else done(null, chunk);
    },
  });
}

/** Lines of a byte stream (split on \n, CR stripped, decoded as UTF-8). */
async function* lines(
  stream: AsyncIterable<Buffer | string>,
  maxLine: number,
): AsyncGenerator<string> {
  const decoder = new TextDecoder("utf-8");
  let parts: Buffer[] = [];
  let length = 0;
  const flush = () => {
    const buf = parts.length === 1 ? parts[0] : Buffer.concat(parts, length);
    parts = [];
    length = 0;
    let text = decoder.decode(buf);
    if (text.endsWith("\r")) text = text.slice(0, -1);
    return text;
  };
  for await (const raw of stream) {
    let chunk = typeof raw === "string" ? Buffer.from(raw) : raw;
    let nl = chunk.indexOf(0x0a);
    while (nl >= 0) {
      parts.push(chunk.subarray(0, nl));
      length += nl;
      yield flush();
      chunk = chunk.subarray(nl + 1);
      nl = chunk.indexOf(0x0a);
    }
    if (chunk.length) {
      parts.push(chunk);
      length += chunk.length;
      if (length > maxLine) throw new ImportFileError("bundle_too_large");
    }
  }
  if (length) yield flush();
}

// ── Content ──────────────────────────────────────────────────────────────────────────────────

interface Ctx {
  emit: ResourceHandler;
  limits: ParseLimits;
  summary: ParseSummary;
}

function issue(ctx: Ctx, i: ParseIssue) {
  ctx.summary.issueCount++;
  if (ctx.summary.issues.length < MAX_ISSUES) ctx.summary.issues.push(i);
}

function isBulkManifest(value: Record<string, unknown>): boolean {
  return (
    Array.isArray(value.output) && typeof value.transactionTime === "string"
  );
}

async function handleValue(
  ctx: Ctx,
  value: unknown,
  file: string | null,
  at: number,
) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    issue(ctx, {
      file,
      at,
      code: "not_resource",
      message: "Not a FHIR resource",
    });
    return;
  }
  const obj = value as Record<string, unknown>;
  if (typeof obj.resourceType !== "string") {
    if (!isBulkManifest(obj)) {
      issue(ctx, {
        file,
        at,
        code: "not_resource",
        message: "Not a FHIR resource",
      });
    }
    return;
  }
  const { resources, issues } = readBundle(obj);
  for (const x of issues) {
    issue(ctx, { file, at: x.at, code: "not_resource", message: x.message });
  }
  for (const r of resources) {
    ctx.summary.resources++;
    await ctx.emit(r, file);
  }
}

/**
 * One file's text: NDJSON when its first non-blank line is a whole JSON value, otherwise one
 * JSON document (a Bundle or a single resource). `strict` (the uploaded file itself) throws
 * on non-JSON; inside a zip a bad entry is reported and skipped.
 */
async function readJsonContent(
  ctx: Ctx,
  stream: AsyncIterable<Buffer | string>,
  file: string | null,
  strict: boolean,
): Promise<"unknown" | "ndjson" | "document"> {
  let mode: "unknown" | "ndjson" | "document" = "unknown";
  let lineNo = 0;
  let doc: string[] = [];
  let docLength = 0;
  for await (let line of lines(stream, ctx.limits.maxBundleBytes)) {
    lineNo++;
    if (lineNo === 1) line = line.replace(/^\uFEFF/, "");
    if (mode === "document") {
      docLength += line.length + 1;
      if (docLength > ctx.limits.maxBundleBytes)
        throw new ImportFileError("bundle_too_large");
      doc.push(line);
      continue;
    }
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (mode === "unknown") {
      if (trimmed[0] !== "{" && trimmed[0] !== "[") {
        if (strict) throw new ImportFileError("not_json");
        issue(ctx, {
          file,
          at: 0,
          code: "not_json",
          message: "File isn't JSON",
        });
        return mode;
      }
      try {
        const value = JSON.parse(trimmed);
        mode = "ndjson";
        await handleValue(ctx, value, file, lineNo);
      } catch (e) {
        if (e instanceof ImportFileError) throw e;
        mode = "document";
        doc = [line];
        docLength = line.length + 1;
      }
      continue;
    }
    let value: unknown;
    try {
      value = JSON.parse(trimmed);
    } catch {
      issue(ctx, {
        file,
        at: lineNo,
        code: "not_json",
        message: "Line is not valid JSON",
      });
      continue;
    }
    await handleValue(ctx, value, file, lineNo);
  }
  if (mode === "document") {
    let value: unknown;
    try {
      value = JSON.parse(doc.join("\n"));
    } catch {
      if (strict) throw new ImportFileError("not_json");
      issue(ctx, {
        file,
        at: 0,
        code: "not_json",
        message: "File isn't valid JSON",
      });
      return mode;
    }
    doc = [];
    await handleValue(ctx, value, file, 0);
  }
  return mode;
}

function isMetadataEntry(name: string): boolean {
  const base = name.split("/").pop() ?? name;
  return name.startsWith("__MACOSX/") || base.startsWith(".");
}

// ── Entry point ──────────────────────────────────────────────────────────────────────────────

/**
 * Reads `input` (a file path or bytes) and calls `onResource` for each resource, in file order.
 * Throws ImportFileError for a file the import refuses.
 */
export async function parseImportFile(
  input: string | Uint8Array,
  onResource: ResourceHandler,
  limits: ParseLimits = DEFAULT_PARSE_LIMITS,
): Promise<ParseSummary> {
  const source =
    typeof input === "string" ? await fileSource(input) : bufferSource(input);
  const summary: ParseSummary = {
    format: "json",
    files: 1,
    resources: 0,
    bytes: source.size,
    unzippedBytes: 0,
    issues: [],
    issueCount: 0,
  };
  const ctx: Ctx = { emit: onResource, limits, summary };
  if (source.size > limits.maxFileBytes) throw new ImportFileError("too_large");
  if (source.size === 0) throw new ImportFileError("empty");

  const head = await source.read(0, 4);
  const unzipped = { total: 0 };

  if (await isZip(source)) {
    summary.format = "zip";
    summary.files = 0;
    let entries;
    try {
      entries = await listZipEntries(source);
    } catch (e) {
      if (e instanceof ZipError) throw new ImportFileError("bad_zip");
      throw e;
    }
    const files = entries.filter(
      (e) => !e.isDirectory && !isMetadataEntry(e.name),
    );
    if (files.length > limits.maxFilesInZip)
      throw new ImportFileError("too_many_files");
    // Quick refusal on the declared sizes; the counter below checks the real ones.
    if (
      files.reduce((n, e) => n + e.uncompressedSize, 0) >
      limits.maxUnzippedBytes
    ) {
      throw new ImportFileError("unzipped_too_large");
    }
    for (const entry of files) {
      const gz = /\.gz$/i.test(entry.name);
      const name = gz ? entry.name.slice(0, -3) : entry.name;
      if (!JSON_NAME.test(name)) {
        issue(ctx, {
          file: entry.name,
          at: 0,
          code: "skipped_file",
          message: "Not a JSON or NDJSON file; left out",
        });
        continue;
      }
      let stream: Readable;
      try {
        stream = await openZipEntry(source, entry);
      } catch (e) {
        if (e instanceof ZipError) throw new ImportFileError("bad_zip");
        throw e;
      }
      if (gz) stream = stream.pipe(createGunzip());
      summary.files++;
      try {
        await readJsonContent(
          ctx,
          stream.pipe(byteCounter(unzipped, limits.maxUnzippedBytes)),
          entry.name,
          false,
        );
      } catch (e) {
        stream.destroy();
        if (e instanceof ImportFileError) throw e;
        // A broken deflate stream or similar: the zip is damaged.
        throw new ImportFileError("bad_zip");
      }
    }
  } else if (head[0] === 0x1f && head[1] === 0x8b) {
    summary.format = "gzip";
    const stream = source.stream(0, source.size).pipe(createGunzip());
    try {
      await readJsonContent(
        ctx,
        stream.pipe(byteCounter(unzipped, limits.maxUnzippedBytes)),
        null,
        true,
      );
    } catch (e) {
      stream.destroy();
      if (e instanceof ImportFileError) throw e;
      throw new ImportFileError("not_json");
    }
  } else {
    const mode = await readJsonContent(
      ctx,
      source.stream(0, source.size),
      null,
      true,
    );
    if (mode === "ndjson") summary.format = "ndjson";
  }

  summary.unzippedBytes = unzipped.total;
  if (summary.resources === 0) throw new ImportFileError("empty");
  return summary;
}
