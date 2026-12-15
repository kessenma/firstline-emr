// apps/web/lib/backup/parts/config.ts
// Server settings for backup uploads (registry: packages/shared/src/server-config).

import {
  DEFAULT_BACKUP_UPLOAD_MAX_GB,
  DEFAULT_SINGLE_UPLOAD_MAX_MB,
  positiveNumber,
} from "./limits";

/** Largest backup accepted in parts (a sanity limit, not a planned ceiling). */
export function backupUploadMaxBytes(): number {
  return Math.floor(
    positiveNumber(process.env.BACKUP_UPLOAD_MAX_GB, DEFAULT_BACKUP_UPLOAD_MAX_GB) * 1024 ** 3,
  );
}

/** Largest backup accepted in a single request (setup page, phone, scripts). */
export function singleUploadMaxBytes(): number {
  return Math.floor(
    positiveNumber(process.env.BACKUP_SINGLE_UPLOAD_MAX_MB, DEFAULT_SINGLE_UPLOAD_MAX_MB) * 1024 ** 2,
  );
}
