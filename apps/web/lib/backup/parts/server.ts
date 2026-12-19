// apps/web/lib/backup/parts/server.ts
// The part-upload handlers wired to this server's storage and database.

import crypto from "crypto";
import { db } from "@/db";
import { backups } from "@/db/schema";
import { storageService } from "@/lib/storage";
import { buildStorageStats, getStorageIndex } from "@/lib/storage/storage-index";
import { backupUploadMaxBytes } from "./config";
import { BACKUP_PART_SIZE } from "./limits";
import { createPartUploads, type NewBackupRow, type SavedBackup } from "./session";

async function availableBytes(): Promise<number | null> {
  // S3 can't report free space. With a configured budget, compare against it.
  const stats = buildStorageStats(await getStorageIndex(true));
  return stats.hasQuota ? stats.availableSpace : null;
}

async function insertBackup(row: NewBackupRow): Promise<SavedBackup> {
  const [backup] = await db.insert(backups).values(row).returning();
  return {
    id: backup.id,
    fileName: backup.fileName,
    fileSize: backup.fileSize,
    status: backup.status,
    backupMode: backup.backupMode,
    totalRecords: backup.totalRecords,
    createdAt: backup.createdAt,
  };
}

let handlers: ReturnType<typeof createPartUploads> | null = null;

export function getPartUploads() {
  handlers ??= createPartUploads({
    store: storageService,
    envPrefix: storageService.getEnvironmentPrefix(),
    partSize: BACKUP_PART_SIZE,
    maxBytes: backupUploadMaxBytes(),
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
    availableBytes,
    insertBackup,
    runInBackground: (task) => {
      task().catch((err) => console.error("[backup parts] background task failed:", err));
    },
  });
  return handlers;
}
