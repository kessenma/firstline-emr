// Docs: https://docs.firstline.care/services/object-storage/
/**
 * 🎯 SHARED STORAGE SERVICE - "OCTOPUS HEAD"
 *
 * This is the centralized service for all file uploads to RustFS object storage.
 * All upload endpoints should use this service to ensure consistency.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 📚 FULL DOCUMENTATION: See ./readme.md
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * 📍 ENDPOINTS USING THIS SERVICE (7/7 migrated - COMPLETE! 🎉):
 * ─────────────────────────────────────────────────────────────────────────
 * [✓] apps/web/app/api/telegram-thread/[telegramChatId]/upload-photo/route.ts
 * [✓] apps/web/app/api/telegram-thread/[telegramChatId]/upload-audio/route.ts
 * [✓] apps/web/app/api/internal-messages/[id]/upload-audio/route.ts
 * [✓] apps/web/app/api/internal-messages/[id]/upload-document/route.ts
 * [✓] apps/web/app/api/internal-messages/[id]/upload-photo/route.ts
 * [✓] apps/web/app/api/patient/[id]/upload-photo/route.ts
 * [✓] apps/web/app/api/upload-license/route.ts
 *
 * 📝 NOTE: Legacy telegram-bot app (apps/telegram-bot) is being deprecated in
 *          favor of apps/notifications-server. The old bot does not use this
 *          service. Future notification uploads will integrate here.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🤖 QUICK GUIDE FOR AI ASSISTANTS:
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Creating a NEW upload endpoint? Follow this pattern:
 *
 * ```typescript
 * import { storageService } from "@/lib/storage";
 *
 * export async function POST(req: NextRequest) {
 *   const formData = await req.formData();
 *   const file = formData.get("file") as File;
 *
 *   const sanitizedId = id.replace(/[^a-zA-Z0-9_-]/g, "");
 *   const basePath = "domain/subdomain/${sanitizedId}";
 *
 *   const result = await storageService.upload({
 *     file,
 *     fileName: file.name,
 *     contentType: file.type || "application/octet-stream",
 *     basePath,
 *   });
 *
 *   return NextResponse.json(result);
 * }
 * ```
 *
 * Then add your endpoint to the list above and in ./readme.md
 *
 * For complete API docs, examples, and migration guide: See ./readme.md
 *
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
  S3Client,
  type S3ClientConfig,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  ListPartsCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  HeadBucketCommand,
} from "@aws-sdk/client-s3";
import type { ListObjectsV2CommandOutput } from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import { getSignedUrl as presignGetObject } from "@aws-sdk/s3-request-presigner";
import { fileLink } from "./fileLinks";
import {
  generateThumbnailBuffer,
  generatePdfThumbnailBuffer,
  thumbnailSourceKind,
  thumbKeyFor,
  thumbPrefixFor,
  THUMB_CONTENT_TYPE,
  THUMB_MAX_SOURCE_BYTES,
  type ThumbStatus,
} from "./thumbnails";
import { FILE_START_BYTES } from "./fileRules";
import {
  CHUNK_BYTES,
  ENCRYPTED_METADATA_KEY,
  ENCRYPTED_METADATA_VALUE,
  FileOpenError,
  FileSealer,
  HEADER_BYTES,
  SEALED_CHUNK_BYTES,
  isSealedMetadata,
  isSealedStart,
  openBuffer,
  openChunks,
  openHeader,
  plainSizeOf,
  planRange,
  sealBuffer,
  sealStream,
  sealedSize,
} from "./fileCrypto";
import { noteUnknownStorageKey, requireStorageKey, storageKeyFor, storageKeyState } from "./storageKey";
import { isDemo } from "@/lib/demo/config";
import { DemoBlockedError } from "@/lib/demo/errors";

// ═══════════════════════════════════════════════════════════════════════════
// TYPE DEFINITIONS
// ═══════════════════════════════════════════════════════════════════════════

export interface UploadOptions {
  /** The file to upload (can be a File object or Buffer) */
  file: File | Buffer;

  /** Original filename (will be sanitized and timestamped) */
  fileName: string;

  /** MIME type of the file (e.g., "image/jpeg", "audio/ogg") */
  contentType: string;

  /**
   * Base path for the file (without environment prefix or timestamp)
   * Example: "telegram/photos/123456789"
   * The service will add environment prefix and timestamp automatically
   */
  basePath: string;

  /**
   * Optional metadata to attach to the file
   * Example: { duration: "30", sender: "patient" }
   */
  metadata?: Record<string, string>;

  /**
   * Optional life of the returned file link in seconds
   * Default: 3600 (1 hour)
   */
  signedUrlExpiry?: number;
}

export interface UploadResult {
  /** Full path to the file in object storage (with environment prefix) */
  filePath: string;

  /** A link to the file that this server answers (fileLinks.ts), working for signedUrlExpiry */
  signedUrl: string;

  /** Original filename */
  fileName: string;

  /** File size in bytes */
  fileSize: number;

  /** MIME type of the uploaded file */
  contentType: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// STORAGE SERVICE CLASS
// ═══════════════════════════════════════════════════════════════════════════

export function s3ClientConfig(): S3ClientConfig {
  const endpoint = process.env.OBJECT_STORAGE_ENDPOINT!;
  return {
    // A bare host means https. A full URL (http://localhost:9100) is used as
    // given, for local development against RustFS without TLS.
    endpoint: endpoint?.includes("://") ? endpoint : `https://${endpoint}`,
    region: process.env.OBJECT_STORAGE_REGION || "us-east-1",
    credentials: {
      accessKeyId: process.env.OBJECT_STORAGE_KEY!,
      secretAccessKey: process.env.OBJECT_STORAGE_SECRET!,
    },
    forcePathStyle: true, // Required for RustFS - use path-style URLs (endpoint/bucket)
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// ENCRYPTED OBJECTS (fileCrypto.ts, storageKey.ts)
// Every write seals the file with its own data key; every read opens it again and
// passes files stored before (no header) through as they are. Callers see plain
// bytes, plain sizes and plain byte ranges either way.
// ═══════════════════════════════════════════════════════════════════════════

/** Metadata every encrypted object is stored with (a HEAD tells its plain size from it). */
const SEALED_METADATA = { [ENCRYPTED_METADATA_KEY]: ENCRYPTED_METADATA_VALUE };

/** What a read returns: plain bytes, whether the object was encrypted or not. */
interface PlainRead {
  chunks: AsyncIterable<Uint8Array>;
  contentType: string | undefined;
  metadata: Record<string, string> | undefined;
  /** Bytes `chunks` yields. */
  length: number;
  /** The whole file's plain size. */
  size: number;
  sealed: boolean;
}

function statusOf(error: unknown): number | undefined {
  return (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
}

function isMissing(error: unknown): boolean {
  const name = (error as { name?: string })?.name;
  return name === "NoSuchKey" || name === "NotFound" || statusOf(error) === 404;
}

/** Total object size from a Content-Range answer ("bytes 0-79/12345"). */
function totalFromContentRange(value: string | undefined): number | null {
  const match = value ? /\/(\d+)\s*$/.exec(value) : null;
  return match ? Number(match[1]) : null;
}

function destroyBody(body: unknown): void {
  (body as { destroy?: () => void } | undefined)?.destroy?.();
}

/** On the server the SDK returns a Node stream, which is async-iterable. */
function bodyChunks(body: unknown): AsyncIterable<Uint8Array> {
  return body as AsyncIterable<Uint8Array>;
}

async function* noChunks(): AsyncGenerator<Uint8Array> {}

/** The first `n` bytes of a stream, and the whole stream again (those bytes first). */
async function peek(
  source: AsyncIterable<Uint8Array>,
  n: number,
): Promise<{ head: Buffer; all: AsyncIterable<Uint8Array>; rest: AsyncIterable<Uint8Array> }> {
  const it = source[Symbol.asyncIterator]();
  const parts: Buffer[] = [];
  let got = 0;
  while (got < n) {
    const r = await it.next();
    if (r.done) break;
    const piece = Buffer.from(r.value.buffer, r.value.byteOffset, r.value.byteLength);
    parts.push(piece);
    got += piece.length;
  }
  const first = Buffer.concat(parts);
  const head = first.subarray(0, Math.min(n, first.length));
  async function* after(from: Buffer): AsyncGenerator<Uint8Array> {
    try {
      if (from.length > 0) yield from;
      for (;;) {
        const r = await it.next();
        if (r.done) return;
        yield r.value;
      }
    } finally {
      await it.return?.();
    }
  }
  return { head, all: after(first), rest: after(first.subarray(head.length)) };
}

/** A web stream that reads `source` only as fast as its reader takes it. */
function toWebStream(source: AsyncIterable<Uint8Array>): ReadableStream<Uint8Array> {
  const it = source[Symbol.asyncIterator]();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const r = await it.next();
        if (r.done) controller.close();
        else controller.enqueue(r.value);
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await it.return?.();
    },
  });
}

/** Passes a stream on and fails it when it isn't exactly `length` bytes. */
async function* exactly(source: AsyncIterable<Uint8Array>, length: number, what: string): AsyncGenerator<Uint8Array> {
  let got = 0;
  for await (const chunk of source) {
    got += chunk.length;
    if (got > length) throw new Error(`${what}: more than the ${length} bytes stated`);
    yield chunk;
  }
  if (got !== length) throw new Error(`${what}: ${got} bytes, expected ${length}`);
}

/** Open a whole encrypted object held in memory, or pass a plain one through. */
function openIfSealed(bytes: Uint8Array, key: string): Buffer {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!isSealedStart(buffer)) return buffer;
  return openBuffer(buffer, findStorageKey, key);
}

/** The storage key a file names; remembers ids this server doesn't have for Server Setup. */
function findStorageKey(id: Buffer): Buffer | null {
  const key = storageKeyFor(id);
  if (!key) noteUnknownStorageKey(id);
  return key;
}

export class StorageService {
  private s3Client: S3Client;
  /** For readObject / readObjectRange; see streamClient(). */
  private streamingClient: S3Client | null = null;
  private bucket: string;
  private environment: string;

  /** Dedup concurrent lazy-thumbnail requests for the same original. */
  private thumbInFlight = new Map<string, Promise<ThumbStatus>>();

  /**
   * Originals that recently failed to thumbnail (HEIC, corrupt, oversized),
   * so a grid re-render doesn't re-download and re-fail them every time.
   * Value is the epoch-ms until which the failure is remembered.
   */
  private thumbFailedUntil = new Map<string, number>();

  constructor() {
    // Initialize S3 client for RustFS
    // Use path-style URLs for RustFS behind Caddy reverse proxy
    const bucket = process.env.OBJECT_STORAGE_BUCKET!;

    this.s3Client = new S3Client(s3ClientConfig());

    this.bucket = bucket;
    this.environment = this.getEnvironment();

    // Validate configuration
    try {
      this.validateConfiguration();
    } catch (error) {
      console.warn("[StorageService] Initialization warning:", error);
    }
  }

  /**
   * Upload a file to RustFS object storage
   *
   * This is the main method that all upload endpoints should use.
   * It handles all the complexity of uploading to RustFS including:
   * - Environment prefixing (dev/staging/prod)
   * - File name sanitization and timestamping
   * - Upload execution
   * - A file link this server answers (fileLinks.ts)
   * - Error handling
   *
   * @param options - Upload configuration options
   * @returns Upload result with file path and file link
   * @throws Error if upload fails
   *
   * @example
   * ```typescript
   * const result = await storageService.upload({
   *   file: fileFromRequest,
   *   fileName: "photo.jpg",
   *   contentType: "image/jpeg",
   *   basePath: "telegram/photos/123456789"
   * });
   *
   * console.log(result.filePath); // "dev/telegram/photos/123456789/2024-01-15T10-30-00-photo.jpg"
   * console.log(result.signedUrl); // "<server>/api/media/file/<ticket>/photo.jpg", valid for 1 hour
   * ```
   */
  async upload(options: UploadOptions): Promise<UploadResult> {
    // A demo server stores no file from anyone, on any screen
    // (docs/features/demo-mode-plan.md, D5 and D10). This is the one place
    // every upload passes, so it holds even for a route the policy misses.
    if (await isDemo()) {
      throw new DemoBlockedError("upload");
    }

    const {
      file,
      fileName,
      contentType,
      basePath,
      metadata,
      signedUrlExpiry = 3600,
    } = options;

    // Build full path with environment prefix and timestamp
    const filePath = this.buildFilePath(basePath, fileName);

    // Every file is stored encrypted; without a key nothing is stored (storageKey.ts).
    const wrapping = requireStorageKey();

    // Convert file to buffer if needed
    const buffer = await this.fileToBuffer(file);

    try {
      console.log("[StorageService] Starting upload:", {
        basePath,
        fileName,
        filePath,
        fileSize: buffer.length,
        contentType,
      });

      // Upload to RustFS, sealed with this file's own data key (fileCrypto.ts)
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: filePath,
          Body: sealBuffer(buffer, wrapping, filePath),
          ContentType: contentType,
          // ACL removed - not supported by RustFS
          Metadata: { ...metadata, ...SEALED_METADATA },
        }),
      );

      console.log("[StorageService] Upload successful:", filePath);

      // Best-effort thumbnail — we already hold the buffer, so this skips the
      // S3 round-trip the lazy path pays. Never fails the upload.
      if (thumbnailSourceKind(contentType, filePath)) {
        await this.createThumbnailQuietly(filePath, buffer, contentType);
      }

      // A link to the file that this server answers
      const signedUrl = await this.getSignedUrl(filePath, signedUrlExpiry);

      return {
        filePath,
        signedUrl,
        fileName,
        fileSize: buffer.length,
        contentType,
      };
    } catch (error) {
      console.error("[StorageService] Upload failed:", {
        basePath,
        fileName,
        filePath,
        error: error instanceof Error ? error.message : error,
        errorStack: error instanceof Error ? error.stack : undefined,
      });

      throw new Error(
        `Failed to upload file: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }

  /**
   * A link to a stored file that this server answers itself (fileLinks.ts):
   * `<server address>/api/media/file/<ticket>/<file name>`. The storage service's own
   * address never leaves the server. Whoever holds the link may open that one file
   * until it expires, so hand it only to someone allowed to see the file.
   *
   * @param filePath - Full path to the file in object storage
   * @param expiresIn - Seconds the link works (default: 3600 = 1 hour, at most 7 days)
   * @returns The link
   * @throws Error if the link can't be made (no server secret to sign it with)
   *
   * @example
   * ```typescript
   * const url = await storageService.getSignedUrl(
   *   "dev/telegram/photos/123/image.jpg",
   *   7200 // 2 hours
   * );
   * ```
   */
  async getSignedUrl(
    filePath: string,
    expiresIn: number = 3600,
  ): Promise<string> {
    try {
      return fileLink(filePath, expiresIn);
    } catch (error) {
      console.error("[StorageService] Failed to make a file link:", {
        filePath,
        error: error instanceof Error ? error.message : error,
      });

      throw new Error(
        `Failed to generate signed URL: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }

  /**
   * The address stored message rows have always kept for a file staff sent to a
   * patient: the storage service's own link to `key` without its signature (it opens
   * nothing by itself). Rows keep that one shape; clients only send it back to the
   * media route as a key. Not for handing to clients as a link.
   */
  async storedMessageAddress(key: string): Promise<string> {
    const signed = await presignGetObject(
      this.s3Client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn: 60 },
    );
    return signed.split("?")[0];
  }

  /**
   * Delete all files matching a prefix
   *
   * This is useful for cleaning up all media associated with a patient or telegram thread.
   * For example, deleting all files under "dev/patient-photos/{patientId}/"
   *
   * @param prefix - The prefix to match files (e.g., "dev/patient-photos/123-456-789")
   * @returns Number of files deleted
   * @throws Error if deletion fails
   *
   * @example
   * ```typescript
   * // Delete all patient photos for a specific patient
   * const count = await storageService.deleteByPrefix(
   *   `${env}/patient-photos/${patientId}`
   * );
   *
   * // Delete all telegram media for a specific chat
   * const count = await storageService.deleteByPrefix(
   *   `${env}/telegram/photos/${chatId}`
   * );
   * ```
   */
  /**
   * Delete exactly one object, plus its thumbnail if one was generated.
   *
   * Prefer this over passing a full key to `deleteByPrefix`. That works, but it
   * is a prefix match: a key ending `photo.jpg` also matches `photo.jpg.bak`
   * and anything else sharing those leading characters. Timestamped filenames
   * make a collision unlikely rather than impossible.
   *
   * Never throws. A failed storage delete must not block the caller from
   * removing the database row — an orphaned object is recoverable, a row
   * pointing at nothing is what users actually see.
   *
   * @returns true if the delete call succeeded
   */
  async deleteObject(key: string): Promise<boolean> {
    try {
      await this.s3Client.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      );

      const thumbKey = thumbKeyFor(key);
      if (thumbKey) {
        await this.s3Client
          .send(new DeleteObjectCommand({ Bucket: this.bucket, Key: thumbKey }))
          .catch(() => {
            // A missing thumbnail is the normal case for non-image uploads.
          });
      }

      // Drop any remembered thumbnail failure so a re-upload to the same key
      // isn't shadowed by the old cooldown.
      this.thumbFailedUntil.delete(key);

      console.log("[StorageService] Deleted object:", key);
      return true;
    } catch (error) {
      console.error("[StorageService] Failed to delete object:", {
        key,
        error: error instanceof Error ? error.message : error,
      });
      return false;
    }
  }

  async deleteByPrefix(prefix: string): Promise<number> {
    let count = await this.deleteObjectsMatching(prefix);

    // Thumbnails mirror the original tree under `{env}/thumbs/` — deleting an
    // entity's media must sweep those too or they orphan forever.
    const thumbPrefix = thumbPrefixFor(prefix);
    if (thumbPrefix) {
      count += await this.deleteObjectsMatching(thumbPrefix);
    }

    return count;
  }

  private async deleteObjectsMatching(prefix: string): Promise<number> {
    try {
      console.log("[StorageService] Deleting files with prefix:", prefix);

      // List all objects with the given prefix
      const listResponse = await this.s3Client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
        }),
      );

      const objects = listResponse.Contents || [];

      if (objects.length === 0) {
        console.log("[StorageService] No files found with prefix:", prefix);
        return 0;
      }

      console.log(
        `[StorageService] Found ${objects.length} files to delete with prefix:`,
        prefix,
      );

      // Delete all objects (max 1000 per request)
      const deleteParams = {
        Bucket: this.bucket,
        Delete: {
          Objects: objects.map((obj) => ({ Key: obj.Key! })),
          Quiet: true,
        },
      };

      await this.s3Client.send(new DeleteObjectsCommand(deleteParams));

      console.log(
        `[StorageService] Successfully deleted ${objects.length} files with prefix:`,
        prefix,
      );

      return objects.length;
    } catch (error) {
      console.error("[StorageService] Failed to delete files by prefix:", {
        prefix,
        error: error instanceof Error ? error.message : error,
        errorStack: error instanceof Error ? error.stack : undefined,
      });

      // Don't throw - log the error and continue
      // Media deletion shouldn't block patient deletion
      console.warn(
        "[StorageService] Continuing despite deletion failure - media may remain in storage",
      );
      return 0;
    }
  }

  /**
   * Ensure a thumbnail exists for an original object key, generating it on
   * demand if missing. This is the lazy path that covers legacy images and
   * Go-bot uploads, which never pass through `upload()`.
   *
   * Returns "ready" when the thumbnail exists (or was just created) and
   * "unavailable" when one cannot be made — not an image, too large, HEIC,
   * corrupt, or the original is gone. "unavailable" is a normal outcome the
   * UI renders as a placeholder, not an error.
   */
  async ensureThumbnail(originalKey: string): Promise<ThumbStatus> {
    const thumbKey = thumbKeyFor(originalKey);
    if (!thumbKey) return "unavailable";

    const failedUntil = this.thumbFailedUntil.get(originalKey);
    if (failedUntil && failedUntil > Date.now()) return "unavailable";

    const inFlight = this.thumbInFlight.get(originalKey);
    if (inFlight) return inFlight;

    const task = this.ensureThumbnailUncached(originalKey, thumbKey).finally(
      () => this.thumbInFlight.delete(originalKey),
    );
    this.thumbInFlight.set(originalKey, task);
    return task;
  }

  private async ensureThumbnailUncached(
    originalKey: string,
    thumbKey: string,
  ): Promise<ThumbStatus> {
    try {
      if ((await this.objectExists(thumbKey)).exists) return "ready";

      const original = await this.objectExists(originalKey);
      const sourceKind = thumbnailSourceKind(original.contentType, originalKey);

      if (
        !original.exists ||
        !sourceKind ||
        original.size > THUMB_MAX_SOURCE_BYTES
      ) {
        return this.rememberThumbFailure(originalKey);
      }

      const buffer = await this.getObjectBuffer(originalKey);
      const thumb =
        sourceKind === "pdf"
          ? await generatePdfThumbnailBuffer(buffer)
          : await generateThumbnailBuffer(buffer);

      await this.putDerived(thumbKey, thumb, THUMB_CONTENT_TYPE);

      return "ready";
    } catch (error) {
      console.warn("[StorageService] Lazy thumbnail failed:", {
        originalKey,
        error: error instanceof Error ? error.message : error,
      });
      return this.rememberThumbFailure(originalKey);
    }
  }

  private rememberThumbFailure(originalKey: string): "unavailable" {
    // Crude bound: wholesale reset rather than LRU — the map only exists to
    // stop repeated decode attempts within a browsing session.
    if (this.thumbFailedUntil.size > 500) this.thumbFailedUntil.clear();
    this.thumbFailedUntil.set(originalKey, Date.now() + 15 * 60 * 1000);
    return "unavailable";
  }

  /**
   * Best-effort thumbnail at upload time, reusing the buffer already in hand.
   * Never throws — an upload must not fail because thumbnailing did.
   */
  private async createThumbnailQuietly(
    originalKey: string,
    original: Buffer,
    contentType?: string,
  ): Promise<void> {
    const thumbKey = thumbKeyFor(originalKey);
    if (!thumbKey || original.length > THUMB_MAX_SOURCE_BYTES) return;

    try {
      const thumb =
        thumbnailSourceKind(contentType, originalKey) === "pdf"
          ? await generatePdfThumbnailBuffer(original)
          : await generateThumbnailBuffer(original);
      await this.putDerived(thumbKey, thumb, THUMB_CONTENT_TYPE);
    } catch (error) {
      console.warn("[StorageService] Upload-time thumbnail failed:", {
        originalKey,
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  /**
   * Store a file made from another (a thumbnail): sealed like every file when the server
   * has its key. Without one only a thumbnail of a file stored before can get here (the
   * original is plain, uploads are refused), and it stays plain like its original.
   */
  private async putDerived(key: string, body: Buffer, contentType: string): Promise<void> {
    const state = storageKeyState();
    const sealed = state.state === "set";
    await this.s3Client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: sealed ? sealBuffer(body, state.key, key) : body,
        ContentType: contentType,
        Metadata: sealed ? SEALED_METADATA : undefined,
      }),
    );
  }

  /**
   * HEAD an object: existence, size, stored content type, and user metadata.
   * S3 lowercases metadata keys — `userId` at upload comes back as `userid`.
   */
  async objectExists(key: string): Promise<{
    exists: boolean;
    size: number;
    contentType?: string;
    metadata?: Record<string, string>;
  }> {
    try {
      const head = await this.s3Client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      const stored = head.ContentLength ?? 0;
      // An encrypted object's plain size follows from its stored size (fileCrypto.ts).
      const size = isSealedMetadata(head.Metadata) ? (plainSizeOf(stored) ?? stored) : stored;
      return {
        exists: true,
        size,
        contentType: head.ContentType,
        metadata: head.Metadata,
      };
    } catch {
      return { exists: false, size: 0 };
    }
  }

  /**
   * Read a small object into memory, e.g. a logo served to browsers. Returns
   * null when it doesn't exist or is bigger than `maxBytes`.
   */
  async getSmallObject(
    key: string,
    maxBytes: number,
  ): Promise<{ body: Buffer; contentType: string | undefined } | null> {
    try {
      const response = await this.s3Client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      if (!response.Body) return null;
      const cap = sealedSize(maxBytes);
      if ((response.ContentLength ?? 0) > cap) {
        destroyBody(response.Body);
        return null;
      }
      const bytes = await response.Body.transformToByteArray();
      if (bytes.byteLength > cap) return null;
      const body = openIfSealed(bytes, key);
      if (body.length > maxBytes) return null;
      return { body, contentType: response.ContentType };
    } catch (error) {
      if (error instanceof FileOpenError) {
        console.error("[StorageService] Can't open stored file:", { key, reason: error.reason });
      }
      return null;
    }
  }

  /**
   * Read an object as plain bytes: all of it, or the plain bytes `range.start` to
   * `range.end` (inclusive; an end past the file stops at its end). An encrypted object is
   * opened chunk by chunk, reading only the chunks the range needs; a plain one (stored
   * before encryption) passes through. Null when the object doesn't exist, unless
   * `throwMissing` (then the storage error is thrown, as the stream reads always did).
   */
  private async readPlain(
    key: string,
    range?: { start: number; end: number },
    throwMissing = false,
    attempt = 1,
  ): Promise<PlainRead | null> {
    const get = async (byteRange?: string, ifMatch?: string) => {
      try {
        return await this.streamClient().send(
          new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: byteRange, IfMatch: ifMatch }),
        );
      } catch (error) {
        if (!throwMissing && isMissing(error)) return null;
        throw error;
      }
    };
    // The second read of a range names the object the header came from: when it was
    // replaced in between (the background job encrypting it), read it again from the top
    // instead of answering bytes of the old shape from the new one.
    const again = (error: unknown) => {
      if (statusOf(error) === 412 && attempt < 3) return this.readPlain(key, range, throwMissing, attempt + 1);
      throw error;
    };

    if (!range) {
      const res = await get();
      if (!res) return null;
      if (!res.Body) throw new Error(`Object has no body: ${key}`);
      const total = res.ContentLength ?? 0;
      const { head, all, rest } = await peek(bodyChunks(res.Body), HEADER_BYTES);
      const base = { contentType: res.ContentType, metadata: res.Metadata };
      if (!isSealedStart(head)) {
        return { ...base, chunks: all, length: total, size: total, sealed: false };
      }
      const plainSize = plainSizeOf(total);
      if (plainSize === null) {
        destroyBody(res.Body);
        throw new FileOpenError("damaged", `Stored file ${key} has the wrong length`);
      }
      const file = this.openStoredHeader(head, key, res.Body);
      return { ...base, chunks: openChunks(file, rest, planRange(plainSize)), length: plainSize, size: plainSize, sealed: true };
    }

    // A range: read the header first to learn whether the object is encrypted.
    let probe;
    try {
      probe = await get(`bytes=0-${HEADER_BYTES - 1}`);
    } catch (error) {
      // 416: an empty object, which no encrypted file is.
      if (statusOf(error) !== 416) throw error;
      return { chunks: noChunks(), contentType: undefined, metadata: undefined, length: 0, size: 0, sealed: false };
    }
    if (!probe) return null;
    if (!probe.Body) throw new Error(`Object has no body: ${key}`);
    const head = Buffer.from(await probe.Body.transformToByteArray());
    const total = totalFromContentRange(probe.ContentRange) ?? head.length;
    const base = { contentType: probe.ContentType, metadata: probe.Metadata };

    if (!isSealedStart(head)) {
      const end = Math.min(range.end, total - 1);
      if (range.start > end) return { ...base, chunks: noChunks(), length: 0, size: total, sealed: false };
      let res;
      try {
        res = await get(`bytes=${range.start}-${end}`, probe.ETag);
      } catch (error) {
        return again(error);
      }
      if (!res) return null;
      if (!res.Body) throw new Error(`Object has no body: ${key}`);
      // A store that ignores Range would send the whole object: refuse rather than
      // answer the wrong bytes.
      if (res.ContentLength !== end - range.start + 1) {
        destroyBody(res.Body);
        throw new Error(`Range read of ${key} returned ${res.ContentLength} bytes`);
      }
      return { ...base, chunks: bodyChunks(res.Body), length: end - range.start + 1, size: total, sealed: false };
    }

    const plainSize = plainSizeOf(total);
    if (plainSize === null) throw new FileOpenError("damaged", `Stored file ${key} has the wrong length`);
    const file = this.openStoredHeader(head, key);
    const end = Math.min(range.end, plainSize - 1);
    if (range.start > end) return { ...base, chunks: noChunks(), length: 0, size: plainSize, sealed: true };
    const plan = planRange(plainSize, range.start, end);
    let res;
    try {
      res = await get(`bytes=${plan.storedStart}-${plan.storedEnd - 1}`, probe.ETag);
    } catch (error) {
      return again(error);
    }
    if (!res) return null;
    if (!res.Body) throw new Error(`Object has no body: ${key}`);
    if (res.ContentLength !== plan.storedEnd - plan.storedStart) {
      destroyBody(res.Body);
      throw new Error(`Range read of ${key} returned ${res.ContentLength} bytes`);
    }
    return { ...base, chunks: openChunks(file, bodyChunks(res.Body), plan), length: plan.take, size: plainSize, sealed: true };
  }

  private openStoredHeader(head: Buffer, key: string, body?: unknown) {
    try {
      return openHeader(head, findStorageKey, key);
    } catch (error) {
      destroyBody(body);
      if (error instanceof FileOpenError && error.reason === "unknown-key") {
        console.error("[StorageService] Stored file names a storage key this server doesn't have:", { key });
      }
      throw error;
    }
  }

  /**
   * Open an object, or the bytes `range.start` to `range.end` (inclusive) of it, for
   * streaming to a client (fileStream.ts). Returns null when the key doesn't exist;
   * other storage errors throw. Reads with the streaming client, so a slow client never
   * makes the server hold the whole object. An encrypted object is decrypted one 64 KiB
   * chunk at a time as the client takes it, and a range reads only its chunks.
   */
  async getObjectStream(key: string, range?: { start: number; end: number }): Promise<{
    body: ReadableStream<Uint8Array>;
    contentType: string | undefined;
    contentLength: number | undefined;
  } | null> {
    const read = await this.readPlain(key, range);
    if (!read) return null;
    return { body: toWebStream(read.chunks), contentType: read.contentType, contentLength: read.length };
  }

  /**
   * The first bytes of an object, for telling its type from its content
   * (fileRules.ts). Null when the object is missing, empty or unreadable.
   */
  async getObjectStart(key: string, bytes: number = FILE_START_BYTES): Promise<Uint8Array | null> {
    try {
      // One read covers the first bytes of a plain file and, of an encrypted one, its
      // header and the chunks that hold them.
      const want = HEADER_BYTES + Math.max(1, Math.ceil(bytes / CHUNK_BYTES)) * SEALED_CHUNK_BYTES;
      const response = await this.s3Client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=0-${want - 1}` }),
      );
      if (!response.Body) return null;
      // A store that ignores Range would send the whole object: don't read it.
      if ((response.ContentLength ?? 0) > want) {
        destroyBody(response.Body);
        return null;
      }
      const start = Buffer.from(await response.Body.transformToByteArray());
      if (!isSealedStart(start)) return start.subarray(0, bytes);
      const plainSize = plainSizeOf(totalFromContentRange(response.ContentRange) ?? start.length);
      if (plainSize === null) return null;
      const file = openHeader(start.subarray(0, HEADER_BYTES), findStorageKey, key);
      const plan = planRange(plainSize, 0, Math.min(bytes, plainSize) - 1);
      const parts: Buffer[] = [];
      for await (const part of openChunks(file, [start.subarray(plan.storedStart, plan.storedEnd)], plan)) {
        parts.push(part);
      }
      return Buffer.concat(parts).subarray(0, bytes);
    } catch {
      return null;
    }
  }

  /** Download an object into memory (opened when encrypted). Only for size-capped internal use. */
  private async getObjectBuffer(key: string): Promise<Buffer> {
    const response = await this.s3Client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!response.Body) {
      throw new Error(`Object has no body: ${key}`);
    }
    return openIfSealed(await response.Body.transformToByteArray(), key);
  }

  /**
   * List files in object storage matching a prefix.
   * Returns file metadata (key, size, lastModified) without downloading content.
   */
  async listFiles(
    prefix: string,
    maxKeys: number = 100,
  ): Promise<
    { key: string; size: number; lastModified: Date | undefined }[]
  > {
    try {
      const response = await this.s3Client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          MaxKeys: maxKeys,
        }),
      );

      return (response.Contents || []).map((obj) => ({
        key: obj.Key!,
        size: obj.Size || 0,
        lastModified: obj.LastModified,
      }));
    } catch (error) {
      console.error("[StorageService] Failed to list files:", {
        prefix,
        error: error instanceof Error ? error.message : error,
      });
      return [];
    }
  }

  /**
   * List every file under a prefix, following S3 continuation tokens.
   *
   * `listFiles` returns at most one page (1000 keys, per the S3 API) and gives
   * no indication that it truncated. Use this when the count matters — summing
   * sizes, or building an index that has to sort across the whole set.
   *
   * @param prefix - Prefix to match (include the environment prefix)
   * @param limit - Safety cap on total keys returned. Defaults to 100k, which
   *                is far above expected volume; the cap existing at all is what
   *                keeps a runaway bucket from exhausting memory.
   * @returns All matching files, plus whether the cap cut the listing short
   */
  async listAllFiles(
    prefix: string,
    limit: number = 100_000,
  ): Promise<{
    files: { key: string; size: number; lastModified: Date | undefined }[];
    truncated: boolean;
  }> {
    const files: { key: string; size: number; lastModified: Date | undefined }[] =
      [];
    let continuationToken: string | undefined = undefined;

    try {
      do {
        const response: ListObjectsV2CommandOutput = await this.s3Client.send(
          new ListObjectsV2Command({
            Bucket: this.bucket,
            Prefix: prefix,
            MaxKeys: 1000,
            ContinuationToken: continuationToken,
          }),
        );

        for (const obj of response.Contents || []) {
          if (!obj.Key) continue;
          files.push({
            key: obj.Key,
            size: obj.Size || 0,
            lastModified: obj.LastModified,
          });
          if (files.length >= limit) {
            return { files, truncated: true };
          }
        }

        continuationToken = response.IsTruncated
          ? response.NextContinuationToken
          : undefined;
      } while (continuationToken);

      return { files, truncated: false };
    } catch (error) {
      console.error("[StorageService] Failed to list all files:", {
        prefix,
        collected: files.length,
        error: error instanceof Error ? error.message : error,
      });
      // Return what we managed to collect rather than nothing — a partial
      // listing still renders, and `truncated` tells the caller not to trust
      // the totals.
      return { files, truncated: true };
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // LARGE FILES (backups sent in parts; lib/backup/parts)
  // Exact keys, no timestamp added. Nothing here holds a whole file in memory.
  // ═════════════════════════════════════════════════════════════════════════

  /** Write a small object at exactly `key`. */
  async putObjectAt(
    key: string,
    body: Uint8Array | string,
    contentType: string,
  ): Promise<void> {
    if (await isDemo()) throw new DemoBlockedError("upload");
    const wrapping = requireStorageKey();
    const bytes = typeof body === "string" ? Buffer.from(body, "utf8") : body;
    await this.s3Client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: sealBuffer(bytes, wrapping, key),
        ContentType: contentType,
        Metadata: SEALED_METADATA,
      }),
    );
  }

  /**
   * Start a multipart upload at `key`; returns its id. `sealed`: the parts are the stored
   * bytes of a file sealed with startSealedObject (marks the object as encrypted).
   */
  async createMultipartUpload(key: string, contentType: string, sealed = false): Promise<string> {
    if (await isDemo()) throw new DemoBlockedError("upload");
    const res = await this.s3Client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
        Metadata: sealed ? SEALED_METADATA : undefined,
      }),
    );
    if (!res.UploadId) throw new Error("Storage did not start the upload");
    return res.UploadId;
  }

  /**
   * Seal a file written in parts at `key` (a backup stored in parts): push its plain
   * bytes, store what comes out in order, then the output of `finish()`. Throws
   * StorageKeyRefusedError when the server has no key.
   */
  startSealedObject(key: string): FileSealer {
    return new FileSealer(requireStorageKey(), key);
  }

  /** Store one part (1-based); returns its ETag. */
  async uploadPart(
    key: string,
    multipartId: string,
    partNumber: number,
    body: Uint8Array,
  ): Promise<string> {
    if (await isDemo()) throw new DemoBlockedError("upload");
    const res = await this.s3Client.send(
      new UploadPartCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: multipartId,
        PartNumber: partNumber,
        Body: body,
        ContentLength: body.length,
      }),
    );
    if (!res.ETag) throw new Error(`Storage did not confirm part ${partNumber}`);
    return res.ETag;
  }

  /** Every part stored so far, following pagination. */
  async listParts(
    key: string,
    multipartId: string,
  ): Promise<{ partNumber: number; size: number; etag: string }[]> {
    const parts: { partNumber: number; size: number; etag: string }[] = [];
    let marker: string | undefined;
    do {
      const res = await this.s3Client.send(
        new ListPartsCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: multipartId,
          PartNumberMarker: marker,
        }),
      );
      for (const p of res.Parts ?? []) {
        if (p.PartNumber && p.ETag) {
          parts.push({ partNumber: p.PartNumber, size: p.Size ?? 0, etag: p.ETag });
        }
      }
      marker = res.IsTruncated ? String(res.NextPartNumberMarker ?? "") : undefined;
    } while (marker);
    return parts;
  }

  /** Join the parts into one object. */
  async completeMultipartUpload(
    key: string,
    multipartId: string,
    parts: { partNumber: number; etag: string }[],
  ): Promise<void> {
    await this.s3Client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: multipartId,
        MultipartUpload: {
          Parts: parts.map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
        },
      }),
    );
  }

  /** Drop a multipart upload and the parts stored for it. */
  async abortMultipartUpload(key: string, multipartId: string): Promise<void> {
    await this.s3Client.send(
      new AbortMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: multipartId,
      }),
    );
  }

  /**
   * The client for streaming reads. The SDK checks the whole-object checksum
   * of an object stored with one PUT in a stream that keeps reading from the
   * network while the caller is still busy, so a large object read slower
   * than it arrives ends up in memory. These reads leave that check out
   * (WHEN_REQUIRED); backups check themselves (SHA-256, the encryption tag).
   */
  private streamClient(): S3Client {
    if (!this.streamingClient) {
      this.streamingClient = new S3Client({
        ...s3ClientConfig(),
        responseChecksumValidation: "WHEN_REQUIRED",
      });
    }
    return this.streamingClient;
  }

  /** Read an object as a stream of chunks (plain bytes; an encrypted object is opened). */
  async *readObject(key: string): AsyncIterable<Uint8Array> {
    const read = await this.readPlain(key, undefined, true);
    if (!read) throw new Error(`Object has no body: ${key}`);
    yield* read.chunks;
  }

  /**
   * Read a whole object into memory. Only for callers that need the bytes at once and
   * already held them in memory (a backup encrypted for download, the sign-in bundle of
   * a restore); stream everything else.
   */
  async readObjectBytes(key: string): Promise<Buffer> {
    const chunks: Uint8Array[] = [];
    for await (const chunk of this.readObject(key)) chunks.push(chunk);
    return Buffer.concat(chunks);
  }

  /** Read plain bytes [start, end) of an object as a stream of chunks. */
  async *readObjectRange(key: string, start: number, end: number): AsyncIterable<Uint8Array> {
    if (end <= start) return;
    const read = await this.readPlain(key, { start, end: end - 1 }, true);
    if (!read) throw new Error(`Object has no body: ${key}`);
    if (read.length !== end - start) {
      throw new Error(`Range read of ${key} returned ${read.length} bytes, expected ${end - start}`);
    }
    let got = 0;
    for await (const chunk of read.chunks) {
      got += chunk.length;
      yield chunk;
    }
    if (got !== end - start) throw new Error(`Read ${got} bytes of ${key}, expected ${end - start}`);
  }

  /**
   * The plain bytes of an object from `start` to its end, as a stream. Empty when
   * `start` is at or past the end. A missing object throws, as other reads do.
   */
  async openObjectFrom(key: string, start: number = 0): Promise<Readable> {
    const read = await this.readPlain(
      key,
      start > 0 ? { start, end: Number.MAX_SAFE_INTEGER } : undefined,
      true,
    );
    if (!read) return Readable.from([]);
    return Readable.from(read.chunks, { objectMode: false });
  }

  /** Write a stream of `contentLength` plain bytes at exactly `key`, sealed as it is read. */
  async putObjectStreamAt(
    key: string,
    body: Readable,
    contentLength: number,
    contentType: string,
  ): Promise<void> {
    if (await isDemo()) throw new DemoBlockedError("upload");
    const wrapping = requireStorageKey();
    await this.s3Client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: Readable.from(sealStream(exactly(body, contentLength, key), wrapping, key), { objectMode: false }),
        ContentLength: sealedSize(contentLength),
        ContentType: contentType,
        Metadata: SEALED_METADATA,
      }),
    );
  }

  /**
   * Copy an object to another key, keeping its stored type and metadata and
   * adding `metadata`. Streams the bytes (GET then PUT, which every
   * S3-compatible store accepts). The copy is sealed for its new path when the server
   * has its key; without one a plain file stays plain. Returns the plain bytes copied.
   */
  async copyObject(fromKey: string, toKey: string, metadata: Record<string, string> = {}): Promise<number> {
    if (await isDemo()) throw new DemoBlockedError("upload");
    const read = await this.readPlain(fromKey, undefined, true);
    if (!read) throw new Error(`Object has no body: ${fromKey}`);
    const state = storageKeyState();
    const { [ENCRYPTED_METADATA_KEY]: _flag, ...kept } = read.metadata ?? {};
    const sealed = state.state === "set";
    await this.s3Client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: toKey,
        Body: Readable.from(sealed ? sealStream(read.chunks, state.key, toKey) : read.chunks, { objectMode: false }),
        ContentLength: sealed ? sealedSize(read.size) : read.size,
        ContentType: read.contentType,
        Metadata: { ...kept, ...metadata, ...(sealed ? SEALED_METADATA : {}) },
      }),
    );
    return read.size;
  }

  /**
   * Delete exactly `key` and nothing else. Unlike deleteObject it throws when
   * storage refuses; a key that is already gone is not an error.
   */
  async removeObjectAt(key: string): Promise<void> {
    await this.s3Client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  /** Whether the bucket answers; throws the storage error otherwise (Server setup's check). */
  async checkBucket(): Promise<void> {
    await this.s3Client.send(new HeadBucketCommand({ Bucket: this.bucket }));
  }

  // ═════════════════════════════════════════════════════════════════════════
  // PUBLIC HELPER METHODS
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * Get the current environment prefix (dev/staging/prod)
   *
   * @returns Environment string ("dev", "staging", or "prod")
   *
   * @example
   * ```typescript
   * const env = storageService.getEnvironmentPrefix();
   * const path = `${env}/patient-photos/${patientId}`;
   * ```
   */
  getEnvironmentPrefix(): string {
    return this.environment;
  }

  // ═════════════════════════════════════════════════════════════════════════
  // PRIVATE HELPER METHODS
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * Build full file path with environment prefix and timestamp
   *
   * Format: {environment}/{basePath}/{timestamp}-{sanitizedFileName}
   * Example: "dev/telegram/photos/123/2024-01-15T10-30-00-photo.jpg"
   */
  private buildFilePath(basePath: string, fileName: string): string {
    // Sanitize filename to remove potentially problematic characters
    const sanitizedFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");

    // Add timestamp to prevent filename collisions
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const uniqueFileName = `${timestamp}-${sanitizedFileName}`;

    // Combine environment, base path, and unique filename
    return `${this.environment}/${basePath}/${uniqueFileName}`;
  }

  /**
   * Convert File or Buffer to Buffer
   * Handles both browser File objects and Node.js Buffers
   */
  private async fileToBuffer(file: File | Buffer): Promise<Buffer> {
    if (Buffer.isBuffer(file)) {
      return file;
    }

    // File object - convert to buffer
    const arrayBuffer = await (file as File).arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  /**
   * Get environment prefix (dev/staging/prod)
   * Based on NODE_ENV environment variable
   */
  private getEnvironment(): string {
    const env = process.env.NODE_ENV as string | undefined;
    if (env === "development") return "dev";
    // Handle staging environment (custom env value)
    if (env === "stage" || env === "staging") return "staging";
    return "prod";
  }

  /**
   * Validate that all required environment variables are set
   * Throws an error if configuration is invalid
   */
  private validateConfiguration(): void {
    const requiredVars = [
      "OBJECT_STORAGE_ENDPOINT",
      "OBJECT_STORAGE_KEY",
      "OBJECT_STORAGE_SECRET",
      "OBJECT_STORAGE_BUCKET",
    ];

    const missing = requiredVars.filter((varName) => !process.env[varName]);

    if (missing.length > 0) {
      throw new Error(
        `[StorageService] Missing required environment variables: ${missing.join(", ")}`,
      );
    }

    // console.log("[StorageService] Configuration validated:", {
    //   endpoint: process.env.OBJECT_STORAGE_ENDPOINT,
    //   bucket: this.bucket,
    //   region: process.env.OBJECT_STORAGE_REGION || "us-east-1",
    //   environment: this.environment,
    // });
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// SINGLETON INSTANCE - USE THIS IN YOUR ENDPOINTS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Singleton instance of the StorageService
 *
 * Import this in your upload endpoints:
 *
 * ```typescript
 * import { storageService } from "@/lib/storage";
 *
 * const result = await storageService.upload({ ... });
 * ```
 */
const globalForStorage = global as unknown as { storageService: StorageService };

export const storageService = globalForStorage.storageService || new StorageService();

if (process.env.NODE_ENV !== "production") globalForStorage.storageService = storageService;
