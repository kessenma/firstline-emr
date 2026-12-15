import { describe, expect, test } from "bun:test";
import { inflateRawSync } from "node:zlib";
import { crc32, ZipWriter, type ByteSink } from "./zip";

/** Collects what the writer sends, like a file would. */
function memorySink(): ByteSink & { bytes(): Buffer } {
  const chunks: Buffer[] = [];
  return {
    async write(chunk) {
      chunks.push(Buffer.from(chunk));
    },
    bytes: () => Buffer.concat(chunks),
  };
}

interface ReadEntry {
  name: string;
  flags: number;
  method: number;
  crc: number;
  data: Buffer;
  unixMode: number;
}

/** A small reader that trusts only the central directory, as the web's import does. */
function readZip(zip: Buffer): ReadEntry[] {
  let eocd = -1;
  for (let i = zip.length - 22; i >= 0; i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("no end record");
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  const out: ReadEntry[] = [];
  for (let n = 0; n < count; n++) {
    expect(zip.readUInt32LE(p)).toBe(0x02014b50);
    const flags = zip.readUInt16LE(p + 8);
    const method = zip.readUInt16LE(p + 10);
    const crc = zip.readUInt32LE(p + 16);
    const csize = zip.readUInt32LE(p + 20);
    const nameLength = zip.readUInt16LE(p + 28);
    const extra = zip.readUInt16LE(p + 30);
    const comment = zip.readUInt16LE(p + 32);
    const external = zip.readUInt32LE(p + 38);
    const offset = zip.readUInt32LE(p + 42);
    const name = zip.subarray(p + 46, p + 46 + nameLength).toString("utf8");
    expect(zip.readUInt32LE(offset)).toBe(0x04034b50);
    const start = offset + 30 + zip.readUInt16LE(offset + 26) + zip.readUInt16LE(offset + 28);
    const raw = zip.subarray(start, start + csize);
    const data = method === 8 ? inflateRawSync(raw) : Buffer.from(raw);
    out.push({ name, flags, method, crc, data, unixMode: external >>> 16 });
    p += 46 + nameLength + extra + comment;
  }
  return out;
}

async function* chunksOf(text: string, size: number) {
  const b = Buffer.from(text);
  for (let i = 0; i < b.length; i += size) yield new Uint8Array(b.subarray(i, i + size));
}

describe("crc32", () => {
  test("matches the standard check value", () => {
    // The CRC-32 check value for the ASCII digits 1 to 9 (IEEE 802.3).
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  test("can be fed in parts", () => {
    const whole = crc32(Buffer.from("made-up line one\nline two\n"));
    const parts = crc32(Buffer.from("line two\n"), crc32(Buffer.from("made-up line one\n")));
    expect(parts).toBe(whole);
  });
});

describe("ZipWriter", () => {
  test("writes deflated entries a central-directory reader can open", async () => {
    const sink = memorySink();
    const zip = new ZipWriter(sink, { now: new Date("2026-12-14T12:00:00Z") });
    const patient = '{"resourceType":"Patient","id":"p-made-up"}\n'.repeat(50);
    const condition = '{"resourceType":"Condition","id":"c-made-up"}\n';
    const a = await zip.addFile("Patient.ndjson", chunksOf(patient, 7));
    const b = await zip.addFile("Condition.ndjson", Buffer.from(condition));
    const total = await zip.finish();

    const bytes = sink.bytes();
    expect(total).toBe(bytes.length);
    const entries = readZip(bytes);
    expect(entries.map((e) => e.name)).toEqual(["Patient.ndjson", "Condition.ndjson"]);
    expect(entries[0].data.toString()).toBe(patient);
    expect(entries[1].data.toString()).toBe(condition);
    expect(entries[0].method).toBe(8);
    expect(entries[0].crc).toBe(crc32(Buffer.from(patient)));
    expect(a).toEqual({ size: Buffer.byteLength(patient), compressedSize: expect.any(Number), crc: crc32(Buffer.from(patient)) });
    expect(a.compressedSize).toBeLessThan(a.size);
    expect(b.size).toBe(Buffer.byteLength(condition));
    // UTF-8 names, sizes after the data (streamed), and owner-only files when unpacked.
    expect(entries[0].flags & 0x0800).toBe(0x0800);
    expect(entries[0].flags & 0x0008).toBe(0x0008);
    expect(entries[0].unixMode & 0o777).toBe(0o600);
  });

  test("an empty zip is still a valid zip", async () => {
    const sink = memorySink();
    const zip = new ZipWriter(sink);
    await zip.finish();
    expect(sink.bytes().length).toBe(22);
    expect(readZip(sink.bytes())).toEqual([]);
  });

  test("an empty entry", async () => {
    const sink = memorySink();
    const zip = new ZipWriter(sink);
    await zip.addFile("Empty.ndjson", new Uint8Array(0));
    await zip.finish();
    const [e] = readZip(sink.bytes());
    expect(e.name).toBe("Empty.ndjson");
    expect(e.data.length).toBe(0);
    expect(e.crc).toBe(0);
  });

  test("a failing source stops the zip with that error", async () => {
    const sink = memorySink();
    const zip = new ZipWriter(sink);
    async function* broken() {
      yield new Uint8Array([1, 2, 3]);
      throw new Error("connection reset");
    }
    await expect(zip.addFile("Patient.ndjson", broken())).rejects.toThrow("connection reset");
  });

  test("no entry after finish, and names are checked", async () => {
    const zip = new ZipWriter(memorySink());
    await expect(zip.addFile("../escape.ndjson", new Uint8Array(0))).rejects.toThrow();
    await expect(zip.addFile("/abs.ndjson", new Uint8Array(0))).rejects.toThrow();
    await zip.finish();
    await expect(zip.addFile("Patient.ndjson", new Uint8Array(0))).rejects.toThrow();
  });
});
