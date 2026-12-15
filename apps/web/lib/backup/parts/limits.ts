// apps/web/lib/backup/parts/limits.ts
// Sizes for uploading a backup in parts. No imports: the browser uses these too.

/** Bytes per part. Below the 10 MB request-body limit the proxy applies. */
export const BACKUP_PART_SIZE = 8 * 1024 * 1024;

/** An upload nobody has touched for this long is removed with its parts. */
export const BACKUP_UPLOAD_IDLE_MS = 24 * 60 * 60 * 1000;

/** Default sanity limit for one backup sent in parts (BACKUP_UPLOAD_MAX_GB). */
export const DEFAULT_BACKUP_UPLOAD_MAX_GB = 50;

/** Default limit for a backup sent in one request (BACKUP_SINGLE_UPLOAD_MAX_MB). */
export const DEFAULT_SINGLE_UPLOAD_MAX_MB = 500;

/** Parts needed for a file of `size` bytes. */
export function partCountFor(size: number, partSize = BACKUP_PART_SIZE): number {
  return Math.max(1, Math.ceil(size / partSize));
}

/** Exact byte count part `n` (1-based) must have. */
export function partSizeFor(size: number, n: number, partSize = BACKUP_PART_SIZE): number {
  const count = partCountFor(size, partSize);
  if (n < count) return partSize;
  return size - partSize * (count - 1);
}

/** "1.5 GB" style text for messages. */
export function formatBytes(bytes: number): string {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let v = bytes;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return u === 0 ? `${v} bytes` : `${v.toFixed(v >= 10 ? 0 : 1)} ${units[u]}`;
}

/** A positive number from an env value, or the default. */
export function positiveNumber(raw: string | undefined, fallback: number): number {
  const n = Number((raw ?? "").trim());
  return raw !== undefined && raw.trim() !== "" && Number.isFinite(n) && n > 0 ? n : fallback;
}
