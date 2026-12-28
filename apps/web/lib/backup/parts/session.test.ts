import { beforeEach, describe, expect, test } from "bun:test";
import crypto from "crypto";
import { encryptBackup } from "../encryptionService";
import { createPartUploads, type PartStore, type PartUploadDeps, type NewBackupRow, type SealedObjectWriter } from "./session";
import { finishPartUpload, uploadBackupInParts, PartUploadError } from "./client";
import { FileSealer, openBuffer, wrappingKeyId } from "../../storage/fileCrypto";

// ── An in-memory object store with S3's multipart calls ──

class MemoryStore implements PartStore {
  objects = new Map<string, Buffer>();
  multiparts = new Map<string, { key: string; parts: Map<number, Buffer> }>();
  aborted: string[] = [];
  private n = 0;

  async putObjectAt(key: string, body: Uint8Array | string) {
    this.objects.set(key, Buffer.from(body as any));
  }
  async getSmallObject(key: string) {
    const body = this.objects.get(key);
    return body ? { body, contentType: "application/json" } : null;
  }
  async deleteObject(key: string) {
    this.objects.delete(key);
    return true;
  }
  async listAllFiles(prefix: string) {
    return {
      files: [...this.objects.entries()]
        .filter(([k]) => k.startsWith(prefix))
        .map(([key, b]) => ({ key, size: b.length, lastModified: undefined })),
      truncated: false,
    };
  }
  async createMultipartUpload(key: string, _contentType?: string, sealed?: boolean) {
    const id = `mp-${++this.n}`;
    this.multiparts.set(id, { key, parts: new Map() });
    if (sealed) this.sealedKeys.add(key);
    return id;
  }
  /** Keys stored as sealed files; the sealer is a pass-through unless a test sets one. */
  sealedKeys = new Set<string>();
  sealerFor: ((key: string) => SealedObjectWriter) | null = null;
  startSealedObject(key: string): SealedObjectWriter {
    return this.sealerFor ? this.sealerFor(key) : { push: (b) => [Buffer.from(b)], finish: () => [] };
  }
  async uploadPart(key: string, id: string, partNumber: number, body: Uint8Array) {
    const mp = this.multiparts.get(id);
    if (!mp || mp.key !== key) throw new Error("NoSuchUpload");
    mp.parts.set(partNumber, Buffer.from(body));
    return `etag-${partNumber}`;
  }
  async listParts(key: string, id: string) {
    const mp = this.multiparts.get(id);
    if (!mp || mp.key !== key) throw new Error("NoSuchUpload");
    return [...mp.parts.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([partNumber, b]) => ({ partNumber, size: b.length, etag: `etag-${partNumber}` }));
  }
  async completeMultipartUpload(key: string, id: string, parts: { partNumber: number }[]) {
    const mp = this.multiparts.get(id)!;
    this.objects.set(key, Buffer.concat(parts.map((p) => mp.parts.get(p.partNumber)!)));
    this.multiparts.delete(id);
  }
  async abortMultipartUpload(key: string, id: string) {
    this.aborted.push(id);
    this.multiparts.delete(id);
  }
  async *readObject(key: string) {
    const b = this.objects.get(key);
    if (!b) throw new Error("NoSuchKey");
    for (let i = 0; i < b.length; i += 777) yield b.subarray(i, i + 777);
  }
}

// ── Helpers ──

const admin = { userId: "admin-1", isAdmin: true };
const otherAdmin = { userId: "admin-2", isAdmin: true };
const staff = { userId: "staff-1", isAdmin: false };
const PART = 1024;

function backupJson(records = 80): Buffer {
  return Buffer.from(
    JSON.stringify({
      version: 1,
      backupMode: "clinical",
      createdAt: "2026-12-01T10:00:00.000Z",
      deviceInfo: { platform: "server", appVersion: "web" },
      tables: {
        patients: {
          columns: ["id", "first_name"],
          records: Array.from({ length: records }, (_, i) => ({ id: `p${i}`, first_name: `Madeup ${i}` })),
        },
        not_a_backup_table: { columns: [], records: [{ id: "x" }] },
      },
    }),
  );
}

const sha = (b: Uint8Array) => crypto.createHash("sha256").update(b).digest("hex");

/** A request whose body records whether anyone read it. */
function trackedRequest(body: Uint8Array, headers: Record<string, string> = {}) {
  const state = { read: false };
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      state.read = true;
      controller.enqueue(body);
      controller.close();
    },
  }, { highWaterMark: 0 });
  const request = new Request("http://test.local/x", {
    method: "POST",
    body: stream,
    headers,
    // @ts-expect-error bun/undici need this for a streamed body
    duplex: "half",
  });
  return { request, state };
}

function partRequest(file: Buffer, n: number, opts: { checksum?: string; length?: number } = {}) {
  const bytes = file.subarray((n - 1) * PART, n * PART);
  return trackedRequest(bytes, {
    "content-length": String(opts.length ?? bytes.length),
    "x-part-sha256": opts.checksum ?? sha(bytes),
  });
}

let store: MemoryStore;
let clock: number;
let inserted: NewBackupRow[];
let deps: PartUploadDeps;
let uploads: ReturnType<typeof createPartUploads>;
let ids: number;
let pending: Promise<void>[];

beforeEach(() => {
  store = new MemoryStore();
  clock = Date.parse("2026-12-15T10:00:00Z");
  inserted = [];
  ids = 0;
  pending = [];
  deps = {
    store,
    envPrefix: "dev",
    partSize: PART,
    maxBytes: 1024 * 1024,
    now: () => clock,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
    availableBytes: async () => null,
    insertBackup: async (row) => {
      inserted.push(row);
      return { id: "backup-1", ...row, status: "available", createdAt: new Date(clock) };
    },
    runInBackground: (task) => {
      pending.push(task());
    },
  };
  uploads = createPartUploads(deps);
});

async function startFor(file: Buffer, checksum?: string, who = admin) {
  return uploads.start(who, { fileName: "backup.json", size: file.length, checksum });
}

async function sendAll(uploadId: string, file: Buffer, upTo = Math.ceil(file.length / PART)) {
  for (let n = 1; n <= upTo; n++) {
    const r = await uploads.putPart(admin, uploadId, String(n), partRequest(file, n).request);
    expect(r.status).toBe(200);
  }
}

async function finishAndWait(uploadId: string, body: Record<string, unknown> = {}) {
  const r = await uploads.finish(admin, uploadId, body);
  await Promise.all(pending);
  const status = await uploads.status(admin, uploadId);
  return { finish: r, status };
}

// ── Tests ──

describe("backup upload in parts", () => {
  test("stores a file sent in order and records the backup", async () => {
    const file = backupJson();
    const s = await startFor(file);
    expect(s.status).toBe(201);
    const { uploadId, partCount, partSize } = s.body as any;
    expect(partSize).toBe(PART);
    expect(partCount).toBe(Math.ceil(file.length / PART));
    expect(partCount).toBeGreaterThan(2);

    await sendAll(uploadId, file);
    const { finish, status } = await finishAndWait(uploadId, { checksum: sha(file) });
    expect(finish.status).toBe(202);
    expect(status.body).toMatchObject({ status: "done", backup: { id: "backup-1", totalRecords: 80 } });

    expect(inserted).toHaveLength(1);
    const row = inserted[0];
    expect(row.createdBy).toBe("admin-1");
    expect(row.checksum).toBe(sha(file));
    expect(row.fileSize).toBe(file.length);
    expect(row.encrypted).toBe(false);
    expect(row.tables).toEqual([{ tableName: "patients", recordCount: 80, columns: ["id", "first_name"] }]);
    // The stored copy is the file, and the staging object is gone.
    expect(store.objects.get(row.filePath)!.equals(file)).toBe(true);
    expect(store.sealedKeys.has(row.filePath)).toBe(true);
    expect([...store.objects.keys()].filter((k) => k.includes("/backups/uploads/") && !k.endsWith(".json"))).toEqual([]);
  });

  test("the stored backup is the sealed file, which opens to the backup", async () => {
    const raw = crypto.randomBytes(32);
    const key = { id: wrappingKeyId(raw), key: raw };
    store.sealerFor = (path) => new FileSealer(key, path);
    const file = backupJson(400);
    const { uploadId } = (await startFor(file)).body as any;
    await sendAll(uploadId, file);
    const { status } = await finishAndWait(uploadId, { checksum: sha(file) });
    expect(status.body).toMatchObject({ status: "done" });
    const row = inserted[0];
    const stored = store.objects.get(row.filePath)!;
    expect(stored.includes(Buffer.from("Madeup 1"))).toBe(false);
    expect(openBuffer(stored, (id) => (id.equals(key.id) ? raw : null), row.filePath).equals(file)).toBe(true);
    expect(row.fileSize).toBe(file.length);
  });

  test("without a storage key the backup is not stored and the upload says why", async () => {
    store.sealerFor = () => {
      throw new Error("no storage key");
    };
    const file = backupJson();
    const { uploadId } = (await startFor(file)).body as any;
    await sendAll(uploadId, file);
    const { status } = await finishAndWait(uploadId, { checksum: sha(file) });
    expect(status.body).toMatchObject({ status: "failed" });
    expect(inserted).toHaveLength(0);
  });

  test("refuses a part sent out of order", async () => {
    const file = backupJson();
    const { uploadId } = (await startFor(file)).body as any;
    const { request, state } = partRequest(file, 2);
    const r = await uploads.putPart(admin, uploadId, "2", request);
    expect(r.status).toBe(409);
    expect(r.body.message).toMatch(/expected part 1/);
    expect(state.read).toBe(false);
    // Re-sending the last part that arrived is fine (a retry after a lost reply).
    await sendAll(uploadId, file, 1);
    const again = await uploads.putPart(admin, uploadId, "1", partRequest(file, 1).request);
    expect(again.status).toBe(200);
  });

  test("refuses to finish while a part is missing", async () => {
    const file = backupJson();
    const { uploadId, partCount } = (await startFor(file)).body as any;
    await sendAll(uploadId, file, partCount - 1);
    const r = await uploads.finish(admin, uploadId, { checksum: sha(file) });
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(new RegExp(`part ${partCount} of ${partCount} is missing`, "i"));
    expect(inserted).toHaveLength(0);
  });

  test("rejects a file whose whole-file checksum doesn't match", async () => {
    const file = backupJson();
    const wrong = sha(Buffer.from("something else"));
    const { uploadId } = (await startFor(file)).body as any;
    await sendAll(uploadId, file);
    expect((await uploads.finish(admin, uploadId, {})).status).toBe(400); // checksum is required
    const { status } = await finishAndWait(uploadId, { checksum: wrong });
    expect(status.body).toMatchObject({ status: "failed" });
    expect(String(status.body.message)).toMatch(/Checksum mismatch/);
    expect(inserted).toHaveLength(0);
    // Neither the staging file nor a stored copy is left behind.
    expect([...store.objects.keys()].filter((k) => !k.endsWith("session.json"))).toEqual([]);
    expect(store.multiparts.size).toBe(0);
  });

  test("a checksum sent at the start is used when finish has none", async () => {
    const file = backupJson();
    const { uploadId } = (await startFor(file, sha(file))).body as any;
    await sendAll(uploadId, file);
    const { status } = await finishAndWait(uploadId, {});
    expect(status.body).toMatchObject({ status: "done" });
  });

  test("rejects a part whose bytes don't match its checksum", async () => {
    const file = backupJson();
    const { uploadId } = (await startFor(file)).body as any;
    const { request, state } = partRequest(file, 1, { checksum: sha(Buffer.from("x")) });
    const r = await uploads.putPart(admin, uploadId, "1", request);
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/Part 1 checksum mismatch/);
    expect(state.read).toBe(true); // the "never read" checks above can tell
    expect((await uploads.status(admin, uploadId)).body.received).toBe(0);
  });

  test("refuses a part of the wrong size before reading it", async () => {
    const file = backupJson();
    const { uploadId } = (await startFor(file)).body as any;
    const { request, state } = partRequest(file, 1, { length: PART + 1 });
    const r = await uploads.putPart(admin, uploadId, "1", request);
    expect(r.status).toBe(413);
    expect(state.read).toBe(false);
  });

  test("an upload left idle expires and its parts are removed", async () => {
    const file = backupJson();
    const { uploadId } = (await startFor(file)).body as any;
    await sendAll(uploadId, file, 1);
    clock += 24 * 60 * 60 * 1000 + 1;
    const { request, state } = partRequest(file, 2);
    const r = await uploads.putPart(admin, uploadId, "2", request);
    expect(r.status).toBe(410);
    expect(state.read).toBe(false);
    expect(store.multiparts.size).toBe(0);
    expect((await uploads.status(admin, uploadId)).status).toBe(404);
  });

  test("the sweep removes uploads nobody finished", async () => {
    const file = backupJson();
    const { uploadId } = (await startFor(file)).body as any;
    await sendAll(uploadId, file, 1);
    clock += 25 * 60 * 60 * 1000;
    expect(await uploads.sweep()).toBe(1);
    expect(store.multiparts.size).toBe(0);
    expect(store.objects.size).toBe(0);
    expect((await uploads.status(admin, uploadId)).status).toBe(404);
  });

  test("non-admins get 403 and their bodies are never read", async () => {
    const file = backupJson();
    expect((await startFor(file, undefined, staff)).status).toBe(403);
    expect((await uploads.start(null, {})).status).toBe(403);
    const { uploadId } = (await startFor(file)).body as any;
    const { request, state } = partRequest(file, 1);
    expect((await uploads.putPart(staff, uploadId, "1", request)).status).toBe(403);
    expect(state.read).toBe(false);
    expect((await uploads.finish(staff, uploadId, {})).status).toBe(403);
    expect((await uploads.status(staff, uploadId)).status).toBe(403);
    expect((await uploads.cancel(staff, uploadId)).status).toBe(403);
  });

  test("another admin's upload id is not found", async () => {
    const file = backupJson();
    const { uploadId } = (await startFor(file)).body as any;
    const { request, state } = partRequest(file, 1);
    expect((await uploads.putPart(otherAdmin, uploadId, "1", request)).status).toBe(404);
    expect(state.read).toBe(false);
    expect((await uploads.status(otherAdmin, uploadId)).status).toBe(404);
  });

  test("refuses at the start a file over the limit or bigger than the free storage", async () => {
    const big = await uploads.start(admin, { fileName: "b.json", size: 2 * 1024 * 1024 });
    expect(big.status).toBe(413);
    expect(big.body.message).toMatch(/BACKUP_UPLOAD_MAX_GB/);

    deps.availableBytes = async () => 1000;
    uploads = createPartUploads(deps);
    const full = await uploads.start(admin, { fileName: "b.json", size: 600 });
    expect(full.status).toBe(507);
    expect(full.body.message).toMatch(/storage/i);
    expect(store.multiparts.size).toBe(0);
  });

  test("an encrypted backup needs its passphrase; a wrong one can be retried without re-sending", async () => {
    const json = backupJson(30);
    const file = encryptBackup(json, "a long made-up passphrase");
    const { uploadId } = (await uploads.start(admin, { fileName: "b.firstline-backup", size: file.length })).body as any;
    await sendAll(uploadId, file);
    const checksum = sha(file);

    const missing = await uploads.finish(admin, uploadId, { checksum });
    expect(missing.status).toBe(400);
    expect(missing.body.message).toMatch(/encrypted.*passphrase/i);

    const wrong = await finishAndWait(uploadId, { checksum, passphrase: "the wrong passphrase" });
    expect(wrong.status.body).toMatchObject({ status: "uploaded" });
    expect(String(wrong.status.body.message)).toMatch(/incorrect passphrase/);
    expect(inserted).toHaveLength(0);

    const right = await finishAndWait(uploadId, { checksum, passphrase: "a long made-up passphrase" });
    expect(right.status.body).toMatchObject({ status: "done" });
    expect(inserted).toHaveLength(1);
    const row = inserted[0];
    expect(row.encrypted).toBe(false);
    expect(row.checksum).toBe(sha(json));
    expect(row.fileSize).toBe(json.length);
    expect(store.objects.get(row.filePath)!.equals(json)).toBe(true);
    expect(store.multiparts.size).toBe(0);
  });
});

// ── The browser client against the same handlers ──

function fakeFetch(opts: { dropFirstTryOfPart?: number } = {}) {
  const calls: string[] = [];
  let dropped = false;
  const impl = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push(`${method} ${url}`);
    const parts = url.split("/").filter(Boolean);
    let r;
    if (url === "/api/admin/POST/backups/upload-parts") {
      r = await uploads.start(admin, JSON.parse(String(init.body)));
    } else if (parts[2] === "POST" && parts[6] === "parts") {
      if (Number(parts[7]) === opts.dropFirstTryOfPart && !dropped) {
        dropped = true;
        throw new TypeError("network error");
      }
      const req = new Request(`http://test.local${url}`, init);
      r = await uploads.putPart(admin, parts[5], parts[7], req);
    } else if (parts[2] === "POST" && parts[6] === "finish") {
      r = await uploads.finish(admin, parts[5], JSON.parse(String(init.body)));
      await Promise.all(pending);
    } else if (parts[2] === "POST" && parts[6] === "cancel") {
      r = await uploads.cancel(admin, parts[5]);
    } else if (parts[2] === "GET") {
      r = await uploads.status(admin, parts[5]);
    } else {
      throw new Error(`unexpected ${url}`);
    }
    return new Response(JSON.stringify(r.body), { status: r.status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("uploadBackupInParts (browser)", () => {
  test("sends the parts in order, retries a lost one, and returns the backup", async () => {
    const json = backupJson(120);
    const file = new Blob([encryptBackup(json, "a long made-up passphrase")]);
    const { impl, calls } = fakeFetch({ dropFirstTryOfPart: 2 });
    const progress: number[] = [];
    const backup = await uploadBackupInParts(Object.assign(file, { name: "b.firstline-backup" }), {
      token: "t",
      passphrase: "a long made-up passphrase",
      fetchImpl: impl,
      sleep: async () => {},
      pollMs: 0,
      onProgress: (p) => progress.push(p.part),
    });
    expect(backup).toMatchObject({ id: "backup-1", totalRecords: 120 });
    const partCalls = calls.filter((c) => c.includes("/parts/")).map((c) => Number(c.split("/").pop()));
    const n = Math.ceil(file.size / PART);
    expect(partCalls).toEqual([1, 2, 2, ...Array.from({ length: n - 2 }, (_, i) => i + 3)]);
    expect(progress.at(-1)).toBe(n);
    expect(inserted[0].checksum).toBe(sha(json));
  });

  test("a wrong passphrase keeps the upload so finish can be retried", async () => {
    const json = backupJson(10);
    const file = new Blob([encryptBackup(json, "a long made-up passphrase")]);
    const { impl, calls } = fakeFetch();
    const opts = { token: "t", fetchImpl: impl, sleep: async () => {}, pollMs: 0 };
    let kept: string | undefined;
    try {
      await uploadBackupInParts(file, { ...opts, passphrase: "not the passphrase" });
    } catch (err) {
      expect(err).toBeInstanceOf(PartUploadError);
      kept = (err as PartUploadError).uploadId;
    }
    expect(kept).toBeTruthy();
    expect(calls.some((c) => c.endsWith("/cancel"))).toBe(false);
    const sentBefore = calls.filter((c) => c.includes("/parts/")).length;
    const backup = await finishPartUpload(kept!, { ...opts, passphrase: "a long made-up passphrase" });
    expect(backup.totalRecords).toBe(10);
    expect(calls.filter((c) => c.includes("/parts/")).length).toBe(sentBefore);
  });
});
