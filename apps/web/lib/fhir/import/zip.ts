// lib/fhir/import/zip.ts
//
// Reads a zip file's entries without a library (none is in the lockfile for apps/web): the
// central directory gives each entry's name, sizes and offset; an entry's bytes are streamed
// through zlib's raw inflater. Only what bulk-export zips use is supported: stored (0) and
// deflate (8) entries, no encryption, no zip64 (files that big exceed the upload limit anyway).

import { Readable } from "node:stream";
import { createInflateRaw } from "node:zlib";

/** Random access to the uploaded bytes (a file on disk or a buffer). */
export interface ByteSource {
  size: number;
  read(start: number, length: number): Promise<Buffer>;
  /** Bytes `start` up to (not including) `end`, streamed. */
  stream(start: number, end: number): Readable;
}

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipError";
  }
}

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  isDirectory: boolean;
}

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

export async function isZip(source: ByteSource): Promise<boolean> {
  if (source.size < 4) return false;
  const head = await source.read(0, 4);
  return head.readUInt32LE(0) === LOC_SIG || head.readUInt32LE(0) === EOCD_SIG;
}

/** The entries listed in the central directory. */
export async function listZipEntries(source: ByteSource): Promise<ZipEntry[]> {
  // The end-of-central-directory record is in the last 22 + 65535 bytes (comment up to 64 KB).
  const tailLength = Math.min(source.size, 22 + 0xffff);
  const tail = await source.read(source.size - tailLength, tailLength);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError("Not a readable zip file");
  const count = tail.readUInt16LE(eocd + 10);
  const cdSize = tail.readUInt32LE(eocd + 12);
  const cdOffset = tail.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new ZipError("Zip64 files aren't supported");
  }
  if (cdOffset + cdSize > source.size)
    throw new ZipError("Not a readable zip file");

  const cd = await source.read(cdOffset, cdSize);
  const entries: ZipEntry[] = [];
  let p = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > cd.length || cd.readUInt32LE(p) !== CEN_SIG) {
      throw new ZipError("Not a readable zip file");
    }
    const flags = cd.readUInt16LE(p + 8);
    const method = cd.readUInt16LE(p + 10);
    const compressedSize = cd.readUInt32LE(p + 20);
    const uncompressedSize = cd.readUInt32LE(p + 24);
    const nameLength = cd.readUInt16LE(p + 28);
    const extraLength = cd.readUInt16LE(p + 30);
    const commentLength = cd.readUInt16LE(p + 32);
    const localHeaderOffset = cd.readUInt32LE(p + 42);
    const name = cd
      .subarray(p + 46, p + 46 + nameLength)
      .toString(flags & 0x800 ? "utf8" : "latin1");
    if (flags & 0x1) throw new ZipError("Encrypted zip files aren't supported");
    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      throw new ZipError("Zip64 files aren't supported");
    }
    entries.push({
      name,
      method,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      isDirectory: name.endsWith("/"),
    });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** The entry's uncompressed bytes as a stream. */
export async function openZipEntry(
  source: ByteSource,
  entry: ZipEntry,
): Promise<Readable> {
  const header = await source.read(entry.localHeaderOffset, 30);
  if (header.length < 30 || header.readUInt32LE(0) !== LOC_SIG) {
    throw new ZipError("Not a readable zip file");
  }
  const start =
    entry.localHeaderOffset +
    30 +
    header.readUInt16LE(26) +
    header.readUInt16LE(28);
  const end = start + entry.compressedSize;
  if (end > source.size) throw new ZipError("Not a readable zip file");
  const raw = source.stream(start, end);
  if (entry.method === 0) return raw;
  if (entry.method === 8) {
    const inflater = createInflateRaw();
    raw.on("error", (e) => inflater.destroy(e));
    inflater.on("close", () => raw.destroy());
    return raw.pipe(inflater);
  }
  raw.destroy();
  throw new ZipError("Zip entry uses an unsupported compression method");
}
