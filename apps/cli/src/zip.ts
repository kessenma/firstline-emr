// apps/cli/src/zip.ts
// A small zip writer on node:zlib, no dependency (OpenEMR plan, Phase 8 → P8-C, CD1). Entries
// are deflated as they stream in, so an export file is never held in memory; sizes and CRC go in
// a data descriptor after each entry and in the central directory, which is what readers (and the
// web's import, lib/fhir/import/zip.ts) trust. Node's own zlib.crc32 only exists from Node 20.15
// and 22.2, so the CRC uses a table built here. No zip64: export files this big would be refused
// by the import's 200 MB limit anyway, and the writer stops before a field would overflow.

import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createDeflateRaw } from "node:zlib";

/** Where the zip's bytes go, in order. A file or stdout; each write may wait (backpressure). */
export interface ByteSink {
  write(chunk: Uint8Array): Promise<void>;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 (IEEE) of `data`; pass the previous value to continue over several parts. */
export function crc32(data: Uint8Array, previous = 0): number {
  let c = (previous ^ 0xffffffff) >>> 0;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const SIG_LOCAL = 0x04034b50;
const SIG_DESCRIPTOR = 0x08074b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_END = 0x06054b50;
/** Bit 3: sizes and CRC follow the data. Bit 11: the name is UTF-8. */
const FLAGS = 0x0008 | 0x0800;
const DEFLATE = 8;
/** Version 2.0 (deflate), made on Unix so the mode below is honoured when unpacked. */
const VERSION_NEEDED = 20;
const MADE_BY_UNIX = (3 << 8) | VERSION_NEEDED;
/** A regular file readable and writable by its owner only (patient data). */
const OWNER_ONLY_FILE = (0o100600 << 16) >>> 0;
const MAX_32 = 0xffffffff;
const MAX_ENTRIES = 0xffff;

export interface EntryResult {
  size: number;
  compressedSize: number;
  crc: number;
}

interface Written extends EntryResult {
  name: Buffer;
  offset: number;
}

function dosTime(d: Date): { time: number; date: number } {
  const year = Math.max(1980, d.getFullYear());
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

function checkName(name: string): Buffer {
  if (!name || name.startsWith("/") || name.includes("\\") || name.split("/").some((p) => p === ".." || p === "")) {
    throw new Error(`Not a safe name for a zip entry: ${name}`);
  }
  const bytes = Buffer.from(name, "utf8");
  if (bytes.length > 0xffff) throw new Error("Zip entry name too long");
  return bytes;
}

export class ZipWriter {
  private offset = 0;
  private readonly entries: Written[] = [];
  private finished = false;
  private busy = false;
  private readonly stamp: { time: number; date: number };

  constructor(
    private readonly sink: ByteSink,
    opts: { now?: Date } = {},
  ) {
    this.stamp = dosTime(opts.now ?? new Date());
  }

  private async put(bytes: Uint8Array): Promise<void> {
    if (this.offset + bytes.length > MAX_32) throw new Error("The zip would be over 4 GB, which this writer can't do");
    this.offset += bytes.length;
    await this.sink.write(bytes);
  }

  /** Adds one entry, deflating `data` as it arrives. Entries are written one after another. */
  async addFile(name: string, data: AsyncIterable<Uint8Array> | Uint8Array): Promise<EntryResult> {
    if (this.finished) throw new Error("The zip is already finished");
    if (this.busy) throw new Error("One entry at a time");
    if (this.entries.length >= MAX_ENTRIES) throw new Error("Too many entries for a zip without zip64");
    const nameBytes = checkName(name);
    this.busy = true;
    try {
      const offset = this.offset;
      const local = Buffer.alloc(30);
      local.writeUInt32LE(SIG_LOCAL, 0);
      local.writeUInt16LE(VERSION_NEEDED, 4);
      local.writeUInt16LE(FLAGS, 6);
      local.writeUInt16LE(DEFLATE, 8);
      local.writeUInt16LE(this.stamp.time, 10);
      local.writeUInt16LE(this.stamp.date, 12);
      // CRC and sizes (14..25) stay 0: they follow in the data descriptor.
      local.writeUInt16LE(nameBytes.length, 26);
      local.writeUInt16LE(0, 28);
      await this.put(local);
      await this.put(nameBytes);

      let crc = 0;
      let size = 0;
      let compressedSize = 0;
      const source = data instanceof Uint8Array ? Readable.from([data]) : Readable.from(data);
      await pipeline(
        source,
        async function* (chunks: AsyncIterable<Uint8Array | string>) {
          for await (const c of chunks) {
            const bytes = typeof c === "string" ? Buffer.from(c) : c;
            crc = crc32(bytes, crc);
            size += bytes.length;
            if (size > MAX_32) throw new Error("A zip entry over 4 GB can't be written without zip64");
            yield bytes;
          }
        },
        createDeflateRaw(),
        new Writable({
          write: (chunk: Buffer, _enc, done) => {
            compressedSize += chunk.length;
            this.put(chunk).then(() => done(), done);
          },
        }),
      );

      const descriptor = Buffer.alloc(16);
      descriptor.writeUInt32LE(SIG_DESCRIPTOR, 0);
      descriptor.writeUInt32LE(crc, 4);
      descriptor.writeUInt32LE(compressedSize, 8);
      descriptor.writeUInt32LE(size, 12);
      await this.put(descriptor);
      this.entries.push({ name: nameBytes, offset, crc, size, compressedSize });
      return { size, compressedSize, crc };
    } finally {
      this.busy = false;
    }
  }

  /** Writes the central directory and the end record; returns the zip's total size in bytes. */
  async finish(): Promise<number> {
    if (this.finished) throw new Error("The zip is already finished");
    this.finished = true;
    const start = this.offset;
    for (const e of this.entries) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(SIG_CENTRAL, 0);
      h.writeUInt16LE(MADE_BY_UNIX, 4);
      h.writeUInt16LE(VERSION_NEEDED, 6);
      h.writeUInt16LE(FLAGS, 8);
      h.writeUInt16LE(DEFLATE, 10);
      h.writeUInt16LE(this.stamp.time, 12);
      h.writeUInt16LE(this.stamp.date, 14);
      h.writeUInt32LE(e.crc, 16);
      h.writeUInt32LE(e.compressedSize, 20);
      h.writeUInt32LE(e.size, 24);
      h.writeUInt16LE(e.name.length, 28);
      // Extra (30), comment (32), disk (34), internal attributes (36): 0.
      h.writeUInt32LE(OWNER_ONLY_FILE, 38);
      h.writeUInt32LE(e.offset, 42);
      await this.put(h);
      await this.put(e.name);
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(SIG_END, 0);
    end.writeUInt16LE(this.entries.length, 8);
    end.writeUInt16LE(this.entries.length, 10);
    end.writeUInt32LE(this.offset - start, 12);
    end.writeUInt32LE(start, 16);
    await this.put(end);
    return this.offset;
  }
}
