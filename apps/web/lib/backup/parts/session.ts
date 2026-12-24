// apps/web/lib/backup/parts/session.ts
//
// Upload a backup in parts, so its size isn't limited by what one request or
// the server's memory can hold.
//
//   start   admin sends name and size; gets an upload id and the part size.
//   part n  each part in order, with the SHA-256 of that part. Parts go
//           straight into an object-storage multipart upload.
//   finish  with the SHA-256 of the whole file (the browser hashes it while
//           sending). Storage joins the parts; the server then reads the file back once
//           as a stream: checks size and checksum, decrypts (.firstline-backup),
//           checks the JSON and counts the records, and writes the JSON to its
//           final place. Only then is the backup listed. Runs in the
//           background; the browser asks for the status.
//
// The state of an upload is a small JSON file next to its parts in storage, so
// it survives a restart. An upload nobody touches for a day is removed.

import crypto from "crypto";
import {
  BACKUP_MAGIC_ACCEPTED,
  BACKUP_MIN_PASSPHRASE_LENGTH,
} from "@firstline/shared/backup";
import {
  type BackupDeviceInfo,
  type BackupMode,
  type BackupTableManifest,
} from "@firstline/shared/admin";
import { BackupDecryptStream } from "../encryptionService";
import { isStorageKeyRefusedError } from "../../storage/storageKey";
import { backupTablesFor } from "../tables";
import { BackupJsonScanner, BackupScanError } from "./jsonScan";
import { BodyTooLargeError, declaredLength, readBodyLimited } from "./body";
import {
  BACKUP_PART_SIZE,
  BACKUP_UPLOAD_IDLE_MS,
  formatBytes,
  partCountFor,
  partSizeFor,
} from "./limits";

/** Seals one stored file as its bytes arrive (lib/storage/fileCrypto.ts, FileSealer). */
export interface SealedObjectWriter {
  push(bytes: Uint8Array): Uint8Array[];
  finish(): Uint8Array[];
}

/** Object storage as the upload needs it (StorageService has these methods). */
export interface PartStore {
  putObjectAt(key: string, body: Uint8Array | string, contentType: string): Promise<void>;
  getSmallObject(key: string, maxBytes: number): Promise<{ body: Buffer } | null>;
  deleteObject(key: string): Promise<boolean>;
  listAllFiles(prefix: string): Promise<{ files: { key: string }[]; truncated: boolean }>;
  createMultipartUpload(key: string, contentType: string, sealed?: boolean): Promise<string>;
  /** The sealer for a file stored in parts at `key`; throws when the server has no storage key. */
  startSealedObject(key: string): SealedObjectWriter;
  uploadPart(key: string, multipartId: string, partNumber: number, body: Uint8Array): Promise<string>;
  listParts(key: string, multipartId: string): Promise<{ partNumber: number; size: number; etag: string }[]>;
  completeMultipartUpload(
    key: string,
    multipartId: string,
    parts: { partNumber: number; etag: string }[],
  ): Promise<void>;
  abortMultipartUpload(key: string, multipartId: string): Promise<void>;
  readObject(key: string): AsyncIterable<Uint8Array>;
}

/** The row written to `backups`, as the single-request upload writes it. */
export interface NewBackupRow {
  createdBy: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  status: "available";
  backupMode: BackupMode;
  encrypted: boolean;
  tables: BackupTableManifest[];
  totalRecords: number;
  checksum: string;
  deviceInfo: BackupDeviceInfo | undefined;
  expiresAt: Date;
}

export interface SavedBackup {
  id: string;
  fileName: string;
  fileSize: number;
  status: string;
  backupMode: string;
  totalRecords: number;
  createdAt: Date | string | null;
}

export interface PartUploadDeps {
  store: PartStore;
  /** Storage key prefix for this environment ("prod", "dev"). */
  envPrefix: string;
  partSize: number;
  /** Largest file accepted (BACKUP_UPLOAD_MAX_GB). */
  maxBytes: number;
  now(): number;
  newId(): string;
  /** Bytes still free in storage, or null when the server can't tell. */
  availableBytes(): Promise<number | null>;
  insertBackup(row: NewBackupRow): Promise<SavedBackup>;
  /** Run work after the response has been sent. */
  runInBackground(task: () => Promise<void>): void;
}

export interface Caller {
  userId: string;
  isAdmin?: boolean;
}

export interface Reply {
  status: number;
  body: Record<string, any>;
}

type UploadStatus = "uploading" | "uploaded" | "assembling" | "done" | "failed";

interface UploadRecord {
  uploadId: string;
  ownerId: string;
  fileName: string;
  size: number;
  /** SHA-256 of the whole file, if sent at the start; finish may send it instead. */
  checksum: string | null;
  partSize: number;
  partCount: number;
  multipartId: string | null;
  received: number;
  status: UploadStatus;
  createdAt: number;
  touchedAt: number;
  message?: string;
  backup?: SavedBackup;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_HEX = /^[0-9a-f]{64}$/;
/** Most parts an S3 multipart upload may have. */
const MAX_PARTS = 10_000;
/** A check that hasn't reported progress for this long has stopped (e.g. a restart). */
const STALE_ASSEMBLY_MS = 15 * 60 * 1000;
/** Write the record's progress time at most this often while checking. */
const TOUCH_EVERY_MS = 30 * 1000;
/** Keep backups 90 days, like the single-request upload. */
const BACKUP_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

const reply = (status: number, body: Record<string, any>): Reply => ({ status, body });
const forbidden = () => reply(403, { message: "Unauthorized access" });
const notFound = () => reply(404, { message: "Upload not found. Start the upload again." });

/** Failure while checking the file. `retry` keeps the file so finish can run again. */
class AssembleError extends Error {
  constructor(message: string, readonly retry: boolean) {
    super(message);
  }
}

export function createPartUploads(deps: PartUploadDeps) {
  const { store } = deps;
  const base = (id: string) => `${deps.envPrefix}/backups/uploads/${id}`;
  const recordKey = (id: string) => `${base(id)}/session.json`;
  const fileKey = (id: string) => `${base(id)}/file`;

  async function load(id: string): Promise<UploadRecord | null> {
    if (!UUID.test(id)) return null;
    const obj = await store.getSmallObject(recordKey(id), 64 * 1024);
    if (!obj) return null;
    try {
      return JSON.parse(obj.body.toString("utf-8")) as UploadRecord;
    } catch {
      return null;
    }
  }

  async function save(rec: UploadRecord): Promise<void> {
    await store.putObjectAt(recordKey(rec.uploadId), JSON.stringify(rec), "application/json");
  }

  async function remove(rec: UploadRecord): Promise<void> {
    if (rec.multipartId) {
      await store.abortMultipartUpload(fileKey(rec.uploadId), rec.multipartId).catch(() => {});
    }
    await store.deleteObject(fileKey(rec.uploadId));
    await store.deleteObject(recordKey(rec.uploadId));
  }

  function idle(rec: UploadRecord): boolean {
    return deps.now() - rec.touchedAt > BACKUP_UPLOAD_IDLE_MS;
  }

  /** The caller's own upload, or the reply to send instead. */
  async function own(caller: Caller | null, id: string): Promise<UploadRecord | Reply> {
    if (!caller || !caller.isAdmin) return forbidden();
    const rec = await load(id);
    if (!rec || rec.ownerId !== caller.userId) return notFound();
    if (rec.status === "assembling" && deps.now() - rec.touchedAt > STALE_ASSEMBLY_MS) {
      rec.status = "uploaded";
      rec.message = "Checking the file stopped before it finished. Try again.";
      rec.touchedAt = deps.now();
      await save(rec);
    }
    if (rec.status !== "assembling" && idle(rec)) {
      await remove(rec);
      return reply(410, { message: "This upload expired after a day without activity. Start it again." });
    }
    return rec;
  }

  // ── start ──

  async function start(caller: Caller | null, input: any): Promise<Reply> {
    if (!caller || !caller.isAdmin) return forbidden();

    const size = Number(input?.size);
    const checksum = input?.checksum ? String(input.checksum).toLowerCase() : null;
    const fileName = String(input?.fileName ?? "backup").slice(0, 200) || "backup";
    if (!Number.isSafeInteger(size) || size <= 0) {
      return reply(400, { message: "size must be the file's size in bytes" });
    }
    if (checksum !== null && !SHA256_HEX.test(checksum)) {
      return reply(400, { message: "checksum must be the file's SHA-256 in hex" });
    }
    if (size > deps.maxBytes) {
      return reply(413, {
        message:
          `This backup is ${formatBytes(size)}; this server accepts up to ${formatBytes(deps.maxBytes)}. ` +
          "An administrator can raise BACKUP_UPLOAD_MAX_GB.",
      });
    }
    const partCount = partCountFor(size, deps.partSize);
    if (partCount > MAX_PARTS) {
      return reply(413, {
        message: `This backup is ${formatBytes(size)}; parts of ${formatBytes(deps.partSize)} allow up to ${formatBytes(deps.partSize * MAX_PARTS)}.`,
      });
    }
    // The upload and the stored copy both sit in storage until the upload is removed.
    const available = await deps.availableBytes().catch(() => null);
    if (available !== null && available < size * 2) {
      return reply(507, {
        message:
          `Not enough room in storage: this backup needs about ${formatBytes(size * 2)} free while it is ` +
          `checked, and ${formatBytes(available)} is left. Free space or raise OBJECT_STORAGE_QUOTA_BYTES.`,
      });
    }

    await sweep().catch((err) => console.warn("[backup parts] sweep failed:", err));

    const uploadId = deps.newId();
    const multipartId = await store.createMultipartUpload(fileKey(uploadId), "application/octet-stream");
    const now = deps.now();
    const rec: UploadRecord = {
      uploadId,
      ownerId: caller.userId,
      fileName,
      size,
      checksum,
      partSize: deps.partSize,
      partCount,
      multipartId,
      received: 0,
      status: "uploading",
      createdAt: now,
      touchedAt: now,
    };
    await save(rec);
    return reply(201, {
      uploadId,
      partSize: deps.partSize,
      partCount,
      idleExpiryHours: BACKUP_UPLOAD_IDLE_MS / 3_600_000,
    });
  }

  // ── part n ──

  async function putPart(caller: Caller | null, id: string, partRaw: string, request: Request): Promise<Reply> {
    const rec = await own(caller, id);
    if (isReply(rec)) return rec;
    if (rec.status !== "uploading") {
      return reply(409, { message: "This upload has all its parts already." });
    }
    const n = Number(partRaw);
    if (!Number.isInteger(n) || n < 1 || n > rec.partCount) {
      return reply(400, { message: `Part number must be between 1 and ${rec.partCount}` });
    }
    if (n > rec.received + 1) {
      return reply(409, {
        message: `Part ${n} is out of order: expected part ${rec.received + 1}.`,
        expectedPart: rec.received + 1,
      });
    }
    const expected = partSizeFor(rec.size, n, rec.partSize);
    const declared = declaredLength(request);
    if (declared !== null && declared > expected) {
      return reply(413, { message: `Part ${n} must be ${expected} bytes; ${declared} were sent.` });
    }
    const partChecksum = (request.headers.get("x-part-sha256") ?? "").toLowerCase();
    if (!SHA256_HEX.test(partChecksum)) {
      return reply(400, { message: "X-Part-Sha256 must be the part's SHA-256 in hex" });
    }

    let bytes: Uint8Array;
    try {
      bytes = await readBodyLimited(request, expected);
    } catch (err) {
      if (err instanceof BodyTooLargeError) {
        return reply(413, { message: `Part ${n} must be ${expected} bytes.` });
      }
      throw err;
    }
    if (bytes.length !== expected) {
      return reply(400, { message: `Part ${n} must be ${expected} bytes; ${bytes.length} arrived.` });
    }
    if (crypto.createHash("sha256").update(bytes).digest("hex") !== partChecksum) {
      return reply(400, { message: `Part ${n} checksum mismatch. Send it again.` });
    }

    await store.uploadPart(fileKey(rec.uploadId), rec.multipartId!, n, bytes);
    rec.received = Math.max(rec.received, n);
    rec.touchedAt = deps.now();
    await save(rec);
    return reply(200, { partNumber: n, received: rec.received, partCount: rec.partCount });
  }

  // ── finish ──

  async function finish(caller: Caller | null, id: string, input: any): Promise<Reply> {
    const rec = await own(caller, id);
    if (isReply(rec)) return rec;
    if (rec.status === "assembling") return reply(202, { status: rec.status });
    if (rec.status === "done") return reply(200, { status: rec.status, backup: rec.backup });
    if (rec.status === "failed") return reply(409, { status: rec.status, message: rec.message });

    const checksum = input?.checksum ? String(input.checksum).toLowerCase() : rec.checksum;
    if (!checksum || !SHA256_HEX.test(checksum)) {
      return reply(400, { message: "checksum must be the whole file's SHA-256 in hex" });
    }

    if (rec.status === "uploading") {
      const parts = await store.listParts(fileKey(rec.uploadId), rec.multipartId!);
      const byNumber = new Map(parts.map((p) => [p.partNumber, p]));
      for (let n = 1; n <= rec.partCount; n++) {
        const part = byNumber.get(n);
        if (!part) {
          return reply(400, { message: `Part ${n} of ${rec.partCount} is missing.`, expectedPart: n });
        }
        if (part.size !== partSizeFor(rec.size, n, rec.partSize)) {
          return reply(400, { message: `Part ${n} has the wrong size. Send it again.`, expectedPart: n });
        }
      }
      await store.completeMultipartUpload(
        fileKey(rec.uploadId),
        rec.multipartId!,
        Array.from({ length: rec.partCount }, (_, i) => ({
          partNumber: i + 1,
          etag: byNumber.get(i + 1)!.etag,
        })),
      );
      rec.multipartId = null;
      rec.status = "uploaded";
      rec.touchedAt = deps.now();
      await save(rec);
    }

    const encrypted = await startsWithBackupMagic(fileKey(rec.uploadId));
    const passphrase = typeof input?.passphrase === "string" ? input.passphrase : "";
    if (encrypted && !passphrase) {
      return reply(400, { message: "This backup is encrypted: enter its passphrase." });
    }
    if (encrypted && passphrase.length < BACKUP_MIN_PASSPHRASE_LENGTH) {
      return reply(400, {
        message: `Passphrase must be at least ${BACKUP_MIN_PASSPHRASE_LENGTH} characters`,
      });
    }

    rec.checksum = checksum;
    rec.status = "assembling";
    rec.message = undefined;
    rec.touchedAt = deps.now();
    await save(rec);
    deps.runInBackground(() => assemble(rec, encrypted ? passphrase : null));
    return reply(202, { status: rec.status });
  }

  async function startsWithBackupMagic(key: string): Promise<boolean> {
    const head: number[] = [];
    for await (const chunk of store.readObject(key)) {
      for (const b of chunk) {
        head.push(b);
        if (head.length >= 4) break;
      }
      if (head.length >= 4) break;
    }
    return BACKUP_MAGIC_ACCEPTED.some((magic) => magic.every((b, i) => head[i] === b));
  }

  async function assemble(rec: UploadRecord, passphrase: string | null): Promise<void> {
    const finalKey = backupKey(deps, rec);
    const writer = new MultipartWriter(store, finalKey, deps.partSize);
    try {
      const fileHash = crypto.createHash("sha256");
      const jsonHash = crypto.createHash("sha256");
      const scanner = new BackupJsonScanner();
      const decrypt = passphrase ? new BackupDecryptStream(passphrase) : null;
      let size = 0;
      let jsonSize = 0;
      let lastTouch = deps.now();

      const takeJson = async (piece: Uint8Array) => {
        if (piece.length === 0) return;
        try {
          scanner.write(piece);
        } catch (err) {
          throw badContent(err, !!decrypt);
        }
        jsonHash.update(piece);
        jsonSize += piece.length;
        await writer.write(piece);
      };

      for await (const chunk of store.readObject(fileKey(rec.uploadId))) {
        fileHash.update(chunk);
        size += chunk.length;
        if (decrypt) {
          let pieces: Uint8Array[];
          try {
            pieces = decrypt.update(chunk);
          } catch (err) {
            throw badContent(err, true);
          }
          for (const p of pieces) await takeJson(p);
        } else {
          await takeJson(chunk);
        }
        if (deps.now() - lastTouch > TOUCH_EVERY_MS) {
          lastTouch = rec.touchedAt = deps.now();
          await save(rec);
        }
      }

      if (size !== rec.size || fileHash.digest("hex") !== rec.checksum) {
        throw new AssembleError("Checksum mismatch — file may be corrupted", false);
      }
      if (decrypt) {
        let last: Uint8Array;
        try {
          last = decrypt.final();
        } catch (err) {
          throw badContent(err, true);
        }
        await takeJson(last);
      }
      let summary;
      try {
        summary = scanner.end();
      } catch (err) {
        throw badContent(err, !!decrypt);
      }

      const backupMode: BackupMode =
        summary.backupMode === "full_migration" ? "full_migration" : "clinical";
      const allowed = backupTablesFor(backupMode);
      const tables: BackupTableManifest[] = summary.tables
        .filter((t) => allowed.includes(t.tableName))
        .map((t) => ({ tableName: t.tableName, recordCount: t.recordCount, columns: t.columns }));
      const totalRecords = tables.reduce((sum, t) => sum + t.recordCount, 0);

      await writer.complete();
      const saved = await deps.insertBackup({
        createdBy: rec.ownerId,
        fileName: finalKey.split("/").pop()!,
        filePath: finalKey,
        fileSize: jsonSize,
        status: "available",
        backupMode,
        encrypted: false,
        tables,
        totalRecords,
        checksum: jsonHash.digest("hex"),
        deviceInfo: isObject(summary.deviceInfo) ? (summary.deviceInfo as BackupDeviceInfo) : undefined,
        expiresAt: new Date(deps.now() + BACKUP_RETENTION_MS),
      });

      await store.deleteObject(fileKey(rec.uploadId));
      rec.status = "done";
      rec.backup = { ...saved, tables } as SavedBackup;
      rec.touchedAt = deps.now();
      await save(rec);
    } catch (err) {
      await writer.abort();
      const retry = err instanceof AssembleError && err.retry;
      const message =
        err instanceof AssembleError || isStorageKeyRefusedError(err)
          ? err.message
          : "Failed to store the backup. Try again.";
      if (!(err instanceof AssembleError)) console.error("[backup parts] finish failed:", err);
      rec.status = retry ? "uploaded" : "failed";
      rec.message = message;
      rec.touchedAt = deps.now();
      if (!retry) await store.deleteObject(fileKey(rec.uploadId));
      await save(rec).catch(() => {});
    }
  }

  // ── status, cancel, sweep ──

  async function status(caller: Caller | null, id: string): Promise<Reply> {
    const rec = await own(caller, id);
    if (isReply(rec)) return rec;
    return reply(200, {
      status: rec.status,
      message: rec.message,
      received: rec.received,
      partCount: rec.partCount,
      backup: rec.backup,
    });
  }

  async function cancel(caller: Caller | null, id: string): Promise<Reply> {
    const rec = await own(caller, id);
    if (isReply(rec)) return rec;
    if (rec.status === "assembling") {
      return reply(409, { message: "The file is being checked; wait for it to finish." });
    }
    await remove(rec);
    return reply(200, { cancelled: true });
  }

  /** Remove uploads nobody has touched for a day. Returns how many. */
  async function sweep(): Promise<number> {
    const { files } = await store.listAllFiles(`${deps.envPrefix}/backups/uploads/`);
    let removed = 0;
    for (const f of files) {
      if (!f.key.endsWith("/session.json")) continue;
      const id = f.key.split("/").at(-2) ?? "";
      const rec = await load(id);
      if (!rec) continue;
      const stale =
        rec.status === "assembling"
          ? deps.now() - rec.touchedAt > BACKUP_UPLOAD_IDLE_MS
          : idle(rec);
      if (stale) {
        await remove(rec);
        removed++;
      }
    }
    return removed;
  }

  return { start, putPart, finish, status, cancel, sweep };
}

function badContent(err: unknown, encrypted: boolean): AssembleError {
  if (encrypted) {
    // Garbage from a wrong passphrase fails the JSON check long before GCM can
    // tell; either way the passphrase is the likely cause. Keep the file.
    return new AssembleError("Decryption failed: incorrect passphrase or corrupted file", true);
  }
  const message = err instanceof BackupScanError ? err.message : "Invalid JSON in backup file";
  return new AssembleError(message, false);
}

function isReply(v: UploadRecord | Reply): v is Reply {
  return "body" in v;
}

function isObject(v: unknown): boolean {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Where the backup lands: like StorageService.upload names a backup file. */
function backupKey(deps: PartUploadDeps, rec: UploadRecord): string {
  const stem = rec.fileName.replace(/\.(json|firstline-backup)$/i, "") || "backup";
  const safe = `${stem}.json`.replace(/[^a-zA-Z0-9._-]/g, "_");
  const timestamp = new Date(deps.now()).toISOString().replace(/[:.]/g, "-");
  return `${deps.envPrefix}/backups/admin/${rec.ownerId}/${timestamp}-${safe}`;
}

/** S3 refuses parts under 5 MiB (except the last); tests may use smaller upload parts. */
const BACKUP_PART_SIZE_MIN = Math.min(BACKUP_PART_SIZE, 5 * 1024 * 1024);

/**
 * Writes a stream into a multipart upload, one part-sized buffer at a time. The stored
 * backup is sealed like every stored file (lib/storage/fileCrypto.ts): the plain bytes go
 * through the store's sealer and the parts hold what comes out.
 */
class MultipartWriter {
  private id: string | null = null;
  private buf: Buffer;
  private fill = 0;
  private parts: { partNumber: number; etag: string }[] = [];
  private sealer: SealedObjectWriter | null = null;

  constructor(
    private readonly store: PartStore,
    private readonly key: string,
    partSize: number,
  ) {
    this.buf = Buffer.allocUnsafe(Math.max(partSize, BACKUP_PART_SIZE_MIN));
  }

  async write(bytes: Uint8Array): Promise<void> {
    for (const sealed of this.sealing().push(bytes)) await this.take(sealed);
  }

  async complete(): Promise<void> {
    for (const sealed of this.sealing().finish()) await this.take(sealed);
    if (this.fill > 0 || this.parts.length === 0) await this.flush();
    await this.store.completeMultipartUpload(this.key, this.id!, this.parts);
    this.id = null;
  }

  async abort(): Promise<void> {
    if (this.id) await this.store.abortMultipartUpload(this.key, this.id).catch(() => {});
    this.id = null;
  }

  /** Made on first use, inside the caller's error handling (no key: the store refuses). */
  private sealing(): SealedObjectWriter {
    if (!this.sealer) this.sealer = this.store.startSealedObject(this.key);
    return this.sealer;
  }

  private async take(bytes: Uint8Array): Promise<void> {
    let offset = 0;
    while (offset < bytes.length) {
      const take = Math.min(this.buf.length - this.fill, bytes.length - offset);
      this.buf.set(bytes.subarray(offset, offset + take), this.fill);
      this.fill += take;
      offset += take;
      if (this.fill === this.buf.length) await this.flush();
    }
  }

  private async flush(): Promise<void> {
    if (!this.id) this.id = await this.store.createMultipartUpload(this.key, "application/json", true);
    const partNumber = this.parts.length + 1;
    const etag = await this.store.uploadPart(this.key, this.id, partNumber, this.buf.subarray(0, this.fill));
    this.parts.push({ partNumber, etag });
    this.fill = 0;
  }
}
