// apps/web/lib/storage/fileStream.test.ts
//
// Byte ranges and the answers of answerStoredFile (fileStream.ts), against an in-memory
// stand-in for object storage that records what it was asked for.

import { describe, expect, test } from "bun:test";
import { answerStoredFile, parseRange, type StoredObjectReader } from "./fileStream";
import { bytes } from "@/lib/testing/fileBytes";

/** A made-up MP4 sound file: an ftyp box (so it is typed by content) and counted filler. */
function soundFile(size: number): Uint8Array {
  const head = bytes("00 00 00 18", "'ftypM4A '", "00 00 00 00", "'M4A mp42'");
  const file = new Uint8Array(size);
  file.set(head);
  for (let i = head.length; i < size; i++) file[i] = i % 251;
  return file;
}

const KEY = "prod/telegram/audio/900000123/note.m4a";
const X = { cacheControl: "x" };

function store(file: Uint8Array | null, storedType = "video/mp4") {
  const asked: string[] = [];
  const reader: StoredObjectReader = {
    objectExists: async () => (file ? { exists: true, size: file.length, contentType: storedType } : { exists: false, size: 0 }),
    getObjectStart: async () => {
      asked.push("start");
      return file ? file.subarray(0, 64) : null;
    },
    getObjectStream: async (_key, range) => {
      asked.push(range ? `range ${range.start}-${range.end}` : "whole");
      if (!file) return null;
      const part = range ? file.subarray(range.start, range.end + 1) : file;
      return { body: new Response(part.slice()).body!, contentType: storedType, contentLength: part.length };
    },
  };
  return { reader, asked };
}

const get = (headers: Record<string, string> = {}) => new Request("http://localhost/f", { headers });

describe("parseRange", () => {
  test("the forms one range can take", () => {
    expect(parseRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=0-1", 1000)).toEqual({ start: 0, end: 1 });
    expect(parseRange("bytes=500-", 1000)).toEqual({ start: 500, end: 999 });
    expect(parseRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=-5000", 1000)).toEqual({ start: 0, end: 999 });
    expect(parseRange("bytes=990-5000", 1000)).toEqual({ start: 990, end: 999 });
    expect(parseRange("BYTES = 1 - 2", 1000)).toEqual({ start: 1, end: 2 });
  });

  test("past the end is unsatisfiable", () => {
    expect(parseRange("bytes=1000-", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=2000-3000", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=-0", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=0-", 0)).toBe("unsatisfiable");
  });

  test("anything else means the whole file", () => {
    for (const header of [null, "", "bytes=", "bytes=-", "bytes=5-2", "bytes=0-1,5-6", "items=0-1", "bytes=a-b"]) {
      expect(parseRange(header, 1000)).toBeNull();
    }
  });
});

describe("answerStoredFile", () => {
  const file = soundFile(5000);

  test("no Range: the whole file, typed by content, ranges offered, one storage read", async () => {
    const { reader, asked } = store(file);
    const res = (await answerStoredFile(reader, KEY, get(), { cacheControl: "private, max-age=60" }))!;
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mp4");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-length")).toBe("5000");
    expect(res.headers.get("cache-control")).toBe("private, max-age=60");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(file);
    expect(asked).toEqual(["whole"]);
  });

  test("a range: 206 with exactly those bytes, read from storage as a range", async () => {
    const { reader, asked } = store(file);
    const res = (await answerStoredFile(reader, KEY, get({ Range: "bytes=1000-1999" }), X))!;
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 1000-1999/5000");
    expect(res.headers.get("content-length")).toBe("1000");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    // Typed by the file's first bytes even though the range doesn't hold them.
    expect(res.headers.get("content-type")).toBe("audio/mp4");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(file.subarray(1000, 2000));
    expect(asked).toEqual(["start", "range 1000-1999"]);
  });

  test("the two-byte probe players send first, an open end and a suffix", async () => {
    const { reader } = store(file);
    const probe = (await answerStoredFile(reader, KEY, get({ Range: "bytes=0-1" }), X))!;
    expect(probe.status).toBe(206);
    expect(probe.headers.get("content-range")).toBe("bytes 0-1/5000");
    expect(new Uint8Array(await probe.arrayBuffer())).toEqual(file.subarray(0, 2));
    const tail = (await answerStoredFile(reader, KEY, get({ Range: "bytes=4990-" }), X))!;
    expect(tail.headers.get("content-range")).toBe("bytes 4990-4999/5000");
    expect(new Uint8Array(await tail.arrayBuffer())).toEqual(file.subarray(4990));
    const suffix = (await answerStoredFile(reader, KEY, get({ Range: "bytes=-10" }), X))!;
    expect(suffix.headers.get("content-range")).toBe("bytes 4990-4999/5000");
  });

  test("past the end: 416 with the length; several ranges or If-Range: the whole file", async () => {
    const { reader } = store(file);
    const past = (await answerStoredFile(reader, KEY, get({ Range: "bytes=5000-" }), X))!;
    expect(past.status).toBe(416);
    expect(past.headers.get("content-range")).toBe("bytes */5000");
    expect(await past.text()).toBe("");
    const several = (await answerStoredFile(reader, KEY, get({ Range: "bytes=0-1,4-5" }), X))!;
    expect(several.status).toBe(200);
    const ifRange = (await answerStoredFile(reader, KEY, get({ Range: "bytes=0-1", "If-Range": '"x"' }), X))!;
    expect(ifRange.status).toBe(200);
    expect(ifRange.headers.get("content-length")).toBe("5000");
  });

  test("HEAD: the same headers, no body", async () => {
    const { reader } = store(file);
    const head = (await answerStoredFile(reader, KEY, new Request("http://localhost/f", { method: "HEAD" }), X))!;
    const whole = (await answerStoredFile(reader, KEY, get(), X))!;
    expect(head.status).toBe(200);
    for (const name of ["content-type", "content-length", "accept-ranges", "content-disposition", "content-security-policy"]) {
      expect(head.headers.get(name)).toBe(whole.headers.get(name));
    }
    expect(await head.text()).toBe("");
  });

  test("a missing file: null in every mode, for the caller to answer", async () => {
    const { reader } = store(null);
    expect(await answerStoredFile(reader, KEY, get(), X)).toBeNull();
    expect(await answerStoredFile(reader, KEY, get({ Range: "bytes=0-1" }), X)).toBeNull();
    expect(await answerStoredFile(reader, KEY, new Request("http://localhost/f", { method: "HEAD" }), X)).toBeNull();
  });

  test("a web page stays a download in a range too", async () => {
    const page = new TextEncoder().encode("<!doctype html><script>alert(1)</script>".padEnd(300, " "));
    const { reader } = store(page, "text/html");
    const res = (await answerStoredFile(reader, KEY.replace(".m4a", ".html"), get({ Range: "bytes=0-99" }), X))!;
    expect(res.status).toBe(206);
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    expect(res.headers.get("content-disposition")).toStartWith("attachment;");
  });
});
