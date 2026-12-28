// apps/web/lib/storage/storageService.sealed.test.ts
//
// StorageService against an in-memory S3: every write is stored encrypted, every read
// gives the plain bytes back (whole, as ranges at chunk edges, from an offset), plain
// files stored before still read as they are, and a server without its storage key
// refuses to store while it keeps reading plain files. Keys and contents are made when
// the test runs.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import { CHUNK_BYTES, FileOpenError, HEADER_BYTES, isSealedStart, sealBuffer, wrappingKeyId } from "./fileCrypto";
import { StorageService } from "./storage-service";
import { StorageKeyRefusedError, forgetUnknownStorageKeysForTests, unknownStorageKeysSeen } from "./storageKey";

type Stored = { body: Buffer; contentType?: string; metadata?: Record<string, string> };

/** Splits a body into uneven pieces, so readers meet chunk edges anywhere. */
function bodyOf(bytes: Buffer) {
  const pieces: Buffer[] = [];
  for (let i = 0; i < bytes.length; ) {
    const n = 1 + Math.floor(Math.random() * 40_000);
    pieces.push(bytes.subarray(i, i + n));
    i += n;
  }
  const stream = Readable.from(pieces) as Readable & { transformToByteArray: () => Promise<Uint8Array> };
  stream.transformToByteArray = async () => new Uint8Array(bytes);
  return stream;
}

async function collectBody(body: unknown): Promise<Buffer> {
  if (Buffer.isBuffer(body) || body instanceof Uint8Array) return Buffer.from(body);
  if (typeof body === "string") return Buffer.from(body);
  const parts: Buffer[] = [];
  for await (const p of body as AsyncIterable<Uint8Array>) parts.push(Buffer.from(p));
  return Buffer.concat(parts);
}

function httpError(name: string, status: number) {
  return Object.assign(new Error(name), { name, $metadata: { httpStatusCode: status } });
}

class FakeS3 {
  objects = new Map<string, Stored>();
  gets: string[] = [];
  /** Called before each read (a test can replace the object in between two reads). */
  beforeGet: ((key: string, range: string | undefined) => void) | null = null;
  private etags = new WeakMap<Stored, string>();
  private writes = 0;

  private etagOf(o: Stored): string {
    let tag = this.etags.get(o);
    if (!tag) {
      tag = `"t${++this.writes}"`;
      this.etags.set(o, tag);
    }
    return tag;
  }

  async send(command: { constructor: { name: string }; input: Record<string, any> }) {
    const { input } = command;
    switch (command.constructor.name) {
      case "PutObjectCommand": {
        const body = await collectBody(input.Body);
        if (input.ContentLength !== undefined && input.ContentLength !== body.length) {
          throw new Error(`stated ${input.ContentLength} bytes, sent ${body.length}`);
        }
        this.objects.set(input.Key, { body, contentType: input.ContentType, metadata: input.Metadata });
        return {};
      }
      case "HeadObjectCommand": {
        const o = this.objects.get(input.Key);
        if (!o) throw httpError("NotFound", 404);
        return { ContentLength: o.body.length, ContentType: o.contentType, Metadata: o.metadata, ETag: this.etagOf(o) };
      }
      case "GetObjectCommand": {
        this.beforeGet?.(input.Key, input.Range);
        const o = this.objects.get(input.Key);
        if (!o) throw httpError("NoSuchKey", 404);
        if (input.IfMatch && input.IfMatch !== this.etagOf(o)) throw httpError("PreconditionFailed", 412);
        this.gets.push(input.Range ?? "all");
        const ETag = this.etagOf(o);
        if (!input.Range) {
          return { Body: bodyOf(o.body), ContentLength: o.body.length, ContentType: o.contentType, Metadata: o.metadata, ETag };
        }
        const [, a, b] = /^bytes=(\d+)-(\d*)$/.exec(input.Range)!;
        const start = Number(a);
        if (start >= o.body.length) throw httpError("InvalidRange", 416);
        const end = Math.min(b === "" ? o.body.length - 1 : Number(b), o.body.length - 1);
        const part = o.body.subarray(start, end + 1);
        return {
          Body: bodyOf(part),
          ContentLength: part.length,
          ContentRange: `bytes ${start}-${end}/${o.body.length}`,
          ContentType: o.contentType,
          Metadata: o.metadata,
          ETag,
        };
      }
      default:
        throw new Error(`FakeS3 has no ${command.constructor.name}`);
    }
  }
}

const saved = { ...process.env };
let s3: FakeS3;
let service: StorageService;

function useKey(setting: string | undefined) {
  if (setting === undefined) delete process.env.FIRSTLINE_STORAGE_KEY;
  else process.env.FIRSTLINE_STORAGE_KEY = setting;
  delete process.env.FIRSTLINE_STORAGE_KEY_FILE;
}

async function text(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  return Buffer.from(await new Response(stream).arrayBuffer());
}

async function collect(source: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const p of source) parts.push(Buffer.from(p));
  return Buffer.concat(parts);
}

beforeEach(() => {
  process.env.OBJECT_STORAGE_ENDPOINT = "http://127.0.0.1:9";
  process.env.OBJECT_STORAGE_KEY = "fake";
  process.env.OBJECT_STORAGE_SECRET = "fake";
  process.env.OBJECT_STORAGE_BUCKET = "fake";
  // Upload answers carry a file link signed with the sign-in secret (fileLinks.ts).
  process.env.NEXTAUTH_SECRET = "made-up-test-secret";
  process.env.NEXTAUTH_URL = "https://emr.example.org";
  delete process.env.DEMO_MODE;
  useKey(crypto.randomBytes(32).toString("hex"));
  s3 = new FakeS3();
  service = new StorageService();
  const inner = service as unknown as { s3Client: FakeS3; streamingClient: FakeS3 };
  inner.s3Client = s3;
  inner.streamingClient = s3;
});

afterEach(() => {
  forgetUnknownStorageKeysForTests();
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
  Object.assign(process.env, saved);
});

describe("stored files are encrypted, and read back plain", () => {
  test("an upload is stored encrypted and reads back whole, by range and from its start", async () => {
    const plain = crypto.randomBytes(3 * CHUNK_BYTES + 1234);
    const result = await service.upload({
      file: plain,
      fileName: "scan.pdf",
      contentType: "application/pdf",
      basePath: "patient-photos/p1",
      metadata: { userid: "u1" },
    });
    const stored = s3.objects.get(result.filePath)!;
    expect(isSealedStart(stored.body)).toBe(true);
    expect(stored.body.includes(plain.subarray(100, 132))).toBe(false);
    expect(stored.metadata).toMatchObject({ userid: "u1", "firstline-encryption": "fle1" });
    expect(result.fileSize).toBe(plain.length);

    expect((await service.objectExists(result.filePath)).size).toBe(plain.length);
    const whole = await service.getObjectStream(result.filePath);
    expect(whole!.contentLength).toBe(plain.length);
    expect((await text(whole!.body)).equals(plain)).toBe(true);

    for (const [start, end] of [
      [0, 0],
      [CHUNK_BYTES - 2, CHUNK_BYTES + 1],
      [2 * CHUNK_BYTES, 2 * CHUNK_BYTES + 99],
      [plain.length - 10, plain.length - 1],
    ]) {
      const part = await service.getObjectStream(result.filePath, { start, end });
      expect(part!.contentLength).toBe(end - start + 1);
      expect((await text(part!.body)).equals(plain.subarray(start, end + 1))).toBe(true);
    }
    expect(Buffer.from((await service.getObjectStart(result.filePath))!).equals(plain.subarray(0, 4096))).toBe(true);
    expect((await collect(service.readObjectRange(result.filePath, 70_000, 140_000))).equals(plain.subarray(70_000, 140_000))).toBe(true);
    expect((await collect(await service.openObjectFrom(result.filePath, 150_000))).equals(plain.subarray(150_000))).toBe(true);
    expect((await service.readObjectBytes(result.filePath)).equals(plain)).toBe(true);
  });

  test("a range reads only the header and the chunks it needs", async () => {
    const plain = crypto.randomBytes(10 * CHUNK_BYTES);
    const { filePath } = await service.upload({ file: plain, fileName: "v.ogg", contentType: "audio/ogg", basePath: "audio/c1" });
    s3.gets = [];
    const part = await service.getObjectStream(filePath, { start: 5 * CHUNK_BYTES + 10, end: 5 * CHUNK_BYTES + 20 });
    await text(part!.body);
    expect(s3.gets).toHaveLength(2);
    const [, a, b] = /^bytes=(\d+)-(\d+)$/.exec(s3.gets[1])!;
    expect(Number(b) - Number(a) + 1).toBe(CHUNK_BYTES + 16);
  });

  test("a plain file stored before is read as it is, whole and by range", async () => {
    const plain = crypto.randomBytes(200_000);
    s3.objects.set("prod/images/1/old.jpg", { body: plain, contentType: "image/jpeg" });
    expect((await service.objectExists("prod/images/1/old.jpg")).size).toBe(plain.length);
    expect((await text((await service.getObjectStream("prod/images/1/old.jpg"))!.body)).equals(plain)).toBe(true);
    const part = await service.getObjectStream("prod/images/1/old.jpg", { start: 1000, end: 1999 });
    expect((await text(part!.body)).equals(plain.subarray(1000, 2000))).toBe(true);
    expect(Buffer.from((await service.getObjectStart("prod/images/1/old.jpg"))!).equals(plain.subarray(0, 4096))).toBe(true);
    expect(await service.getObjectStream("prod/images/1/missing.jpg")).toBeNull();
  });

  test("small writes and copies are sealed for their own path", async () => {
    await service.putObjectAt("dev/backups/uploads/u1.json", JSON.stringify({ a: 1 }), "application/json");
    expect(isSealedStart(s3.objects.get("dev/backups/uploads/u1.json")!.body)).toBe(true);
    expect((await service.getSmallObject("dev/backups/uploads/u1.json", 1000))!.body.toString()).toBe('{"a":1}');

    const old = crypto.randomBytes(5000);
    s3.objects.set("prod/medical_license/a.pdf", { body: old, contentType: "application/pdf", metadata: { userid: "u9" } });
    expect(await service.copyObject("prod/medical_license/a.pdf", "prod/medical_license/u9/a.pdf")).toBe(old.length);
    const copy = s3.objects.get("prod/medical_license/u9/a.pdf")!;
    expect(isSealedStart(copy.body)).toBe(true);
    expect(copy.metadata).toMatchObject({ userid: "u9", "firstline-encryption": "fle1" });
    expect((await service.readObjectBytes("prod/medical_license/u9/a.pdf")).equals(old)).toBe(true);

    const streamed = crypto.randomBytes(3 * CHUNK_BYTES);
    await service.putObjectStreamAt("dev/import/f.ndjson", Readable.from([streamed]), streamed.length, "application/x-ndjson");
    expect((await service.readObjectBytes("dev/import/f.ndjson")).equals(streamed)).toBe(true);
    await expect(
      service.putObjectStreamAt("dev/import/g.ndjson", Readable.from([streamed]), streamed.length + 1, "application/x-ndjson"),
    ).rejects.toThrow();
  });

  test("a file sealed for one path does not open at another", async () => {
    const { filePath } = await service.upload({ file: crypto.randomBytes(100), fileName: "a.jpg", contentType: "image/jpeg", basePath: "x" });
    s3.objects.set("prod/elsewhere/a.jpg", s3.objects.get(filePath)!);
    await expect(service.readObjectBytes("prod/elsewhere/a.jpg")).rejects.toThrow(FileOpenError);
    // A damaged or moved file is not a sign of the wrong key: uploads go on.
    await service.upload({ file: crypto.randomBytes(10), fileName: "b.jpg", contentType: "image/jpeg", basePath: "x" });
  });
});

describe("a server without its storage key", () => {
  test("refuses to store and keeps reading plain files", async () => {
    useKey(undefined);
    await expect(
      service.upload({ file: Buffer.from("photo"), fileName: "a.jpg", contentType: "image/jpeg", basePath: "x" }),
    ).rejects.toBeInstanceOf(StorageKeyRefusedError);
    await expect(service.putObjectAt("k", "v", "text/plain")).rejects.toBeInstanceOf(StorageKeyRefusedError);
    expect(s3.objects.size).toBe(0);

    const plain = crypto.randomBytes(1000);
    s3.objects.set("prod/images/1/old.jpg", { body: plain, contentType: "image/jpeg" });
    expect((await text((await service.getObjectStream("prod/images/1/old.jpg"))!.body)).equals(plain)).toBe(true);
  });

  test("a key too short to use is refused the same way", async () => {
    useKey("short");
    await expect(
      service.upload({ file: Buffer.from("x"), fileName: "a.jpg", contentType: "image/jpeg", basePath: "x" }),
    ).rejects.toBeInstanceOf(StorageKeyRefusedError);
  });

  test("a file made with another key can't be opened, and Server Setup learns its fingerprint", async () => {
    const other = crypto.randomBytes(32);
    const id = wrappingKeyId(other);
    s3.objects.set("prod/images/2/a.jpg", {
      body: sealBuffer(crypto.randomBytes(500), { id, key: other }, "prod/images/2/a.jpg"),
      metadata: { "firstline-encryption": "fle1" },
    });
    await expect(service.readObjectBytes("prod/images/2/a.jpg")).rejects.toThrow("storage key this server doesn't have");
    expect(unknownStorageKeysSeen()).toContain((id.toString("hex").match(/.{4}/g) ?? []).join(" "));
    // The key set is not the one files were made with: new files are refused, plainly.
    const refused = service.upload({ file: Buffer.from("x"), fileName: "b.jpg", contentType: "image/jpeg", basePath: "x" });
    await expect(refused).rejects.toBeInstanceOf(StorageKeyRefusedError);
    await expect(refused).rejects.toThrow("does not open files stored with it before");
  });
});

describe("while the background job and a rotation run", () => {
  test("a file on the previous key opens whole and by range; new files use the current key", async () => {
    const oldValue = crypto.randomBytes(32).toString("hex");
    const oldKey = Buffer.from(oldValue, "hex");
    const plain = crypto.randomBytes(3 * CHUNK_BYTES + 5);
    s3.objects.set("prod/audio/1/v.ogg", {
      body: sealBuffer(plain, { id: wrappingKeyId(oldKey), key: oldKey }, "prod/audio/1/v.ogg"),
      contentType: "audio/ogg",
      metadata: { "firstline-encryption": "fle1" },
    });
    process.env.FIRSTLINE_STORAGE_KEY_PREVIOUS = oldValue;
    expect((await service.readObjectBytes("prod/audio/1/v.ogg")).equals(plain)).toBe(true);
    const part = await service.getObjectStream("prod/audio/1/v.ogg", { start: CHUNK_BYTES - 3, end: CHUNK_BYTES + 3 });
    expect((await text(part!.body)).equals(plain.subarray(CHUNK_BYTES - 3, CHUNK_BYTES + 4))).toBe(true);
    // Files on the previous key don't count as files on an unknown key: uploads go on.
    expect(unknownStorageKeysSeen()).toEqual([]);
    const { filePath } = await service.upload({ file: Buffer.from("new"), fileName: "n.jpg", contentType: "image/jpeg", basePath: "x" });
    expect(s3.objects.get(filePath)!.body.subarray(5, 13).equals(wrappingKeyId(oldKey))).toBe(false);
  });

  test("a range of a plain file encrypted between the header read and the range read gives the right bytes", async () => {
    const plain = crypto.randomBytes(5 * CHUNK_BYTES);
    const key = "prod/videos/1/clip.mp4";
    s3.objects.set(key, { body: plain, contentType: "video/mp4" });
    const current = process.env.FIRSTLINE_STORAGE_KEY!;
    const wrapping = { id: wrappingKeyId(Buffer.from(current, "hex")), key: Buffer.from(current, "hex") };
    let swapped = false;
    s3.beforeGet = (k, range) => {
      // The job replaces the file right after the reader looked at its first bytes.
      if (k === key && range && range !== `bytes=0-${HEADER_BYTES - 1}` && !swapped) {
        swapped = true;
        s3.objects.set(key, { body: sealBuffer(plain, wrapping, key), contentType: "video/mp4", metadata: { "firstline-encryption": "fle1" } });
      }
    };
    const part = await service.getObjectStream(key, { start: 2 * CHUNK_BYTES + 7, end: 3 * CHUNK_BYTES + 7 });
    expect(swapped).toBe(true);
    expect((await text(part!.body)).equals(plain.subarray(2 * CHUNK_BYTES + 7, 3 * CHUNK_BYTES + 8))).toBe(true);
  });
});
