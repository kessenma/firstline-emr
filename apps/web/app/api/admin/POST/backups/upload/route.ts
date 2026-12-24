// apps/web/app/api/admin/POST/backups/upload/route.ts
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import crypto from "crypto";
import { db } from "@/db";
import { backups } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { storageService } from "@/lib/storage";
import { encryptBackup } from "@/lib/backup/encryptionService";
import {
  type BackupTableManifest,
  type BackupDeviceInfo,
  type BackupMode,
} from "@firstline/shared/admin";
import { splitBackupTables } from "@/lib/backup/tables";
import { enumValueProblem } from "@/lib/enumField";
import { BACKUP_MIN_PASSPHRASE_LENGTH } from "@firstline/shared/backup";
import { demoBlockedResponse } from "@/lib/demo/http";
import { BodyTooLargeError, boundedBody } from "@/lib/backup/parts/body";
import { singleUploadMaxBytes } from "@/lib/backup/parts/config";
import { formatBytes } from "@/lib/backup/parts/limits";
import { BackupScanError } from "@/lib/backup/parts/jsonScan";
import { summarizeBackupBytes } from "@/lib/backup/stream/backupFile";

export async function POST(request: Request) {
  const demoBlock = await demoBlockForUpload(request);
  if (demoBlock) return demoBlock;
  try {
    const session = await verifySessionFromRequest(request);
    if (!session || !session.isAdmin) {
      return NextResponse.json(
        { message: "Unauthorized access" },
        { status: 403 },
      );
    }

    // One request holds the whole file in memory: cap it. The admin dashboard
    // sends larger backups in parts (upload-parts).
    let formData: FormData;
    try {
      formData = await (await boundedBody(request, singleUploadMaxBytes())).formData();
    } catch (err) {
      if (err instanceof BodyTooLargeError) {
        return NextResponse.json(
          {
            message: `Backup is larger than ${formatBytes(err.limit)}, the most one request may carry (BACKUP_SINGLE_UPLOAD_MAX_MB). Upload it from the admin dashboard, which sends it in parts.`,
          },
          { status: 413 },
        );
      }
      throw err;
    }
    const file = formData.get("file") as File | null;
    const checksum = formData.get("checksum") as string | null;
    const tablesJson = formData.get("tables") as string | null;
    const totalRecords = formData.get("totalRecords") as string | null;
    const deviceInfoJson = formData.get("deviceInfo") as string | null;
    const backupMode = (formData.get("backupMode") as BackupMode) || "clinical";
    const passphrase = formData.get("passphrase") as string | null;

    // backupMode goes into an enum column: a value outside the database's list is a 400 that
    // names the field (lib/enumField.ts), before the file is stored, not a 500 after it.
    const modeProblem = enumValueProblem("backupMode", backupMode, backups.backupMode);
    if (modeProblem) {
      return NextResponse.json({ message: modeProblem, field: "backupMode" }, { status: 400 });
    }

    // Validate passphrase if provided
    const shouldEncrypt = !!passphrase;
    if (shouldEncrypt && passphrase.length < BACKUP_MIN_PASSPHRASE_LENGTH) {
      return NextResponse.json(
        { message: `Passphrase must be at least ${BACKUP_MIN_PASSPHRASE_LENGTH} characters` },
        { status: 400 },
      );
    }

    if (!file || !tablesJson || !totalRecords) {
      return NextResponse.json(
        { message: "Missing required fields: file, tables, totalRecords" },
        { status: 400 },
      );
    }

    // Parse metadata
    const listedTables: BackupTableManifest[] = JSON.parse(tablesJson);
    const deviceInfo: BackupDeviceInfo | undefined = deviceInfoJson
      ? JSON.parse(deviceInfoJson)
      : undefined;

    // Tables this server doesn't know (a newer phone's list) are left out of the manifest and
    // never restored, rather than refusing the whole backup.
    const { known: tables, ignored: ignoredTables } = splitBackupTables(
      listedTables,
      backupMode,
      (t) => t.tableName,
    );

    // Read file content and validate checksum
    const fileBuffer = Buffer.from(await file.arrayBuffer());
    if (checksum) {
      const computedHash = crypto
        .createHash("sha256")
        .update(fileBuffer)
        .digest("hex");
      if (computedHash !== checksum) {
        return NextResponse.json(
          { message: "Checksum mismatch — file may be corrupted" },
          { status: 400 },
        );
      }
    }

    // Validate JSON structure (read in place: a parsed copy would take
    // several times the file's size in memory)
    try {
      summarizeBackupBytes(fileBuffer);
    } catch (err) {
      if (!(err instanceof BackupScanError)) throw err;
      return NextResponse.json(
        {
          message: err.message.startsWith("Invalid backup format")
            ? "Invalid backup format: missing version or tables"
            : "Invalid JSON in backup file",
        },
        { status: 400 },
      );
    }

    // Optionally encrypt before uploading to S3
    const fileToUpload = shouldEncrypt
      ? encryptBackup(fileBuffer, passphrase!)
      : fileBuffer;
    const uploadFileName = shouldEncrypt
      ? (file.name || `backup-${Date.now()}`).replace(/\.json$/i, "") + ".firstline-backup"
      : file.name || `backup-${Date.now()}.json`;
    const uploadContentType = shouldEncrypt
      ? "application/octet-stream"
      : "application/json";

    // Upload to S3
    const uploadResult = await storageService.upload({
      file: fileToUpload,
      fileName: uploadFileName,
      contentType: uploadContentType,
      basePath: `backups/admin/${session.userId}`,
    });

    // Create DB record
    const [backup] = await db
      .insert(backups)
      .values({
        createdBy: session.userId,
        fileName: uploadResult.fileName,
        filePath: uploadResult.filePath,
        fileSize: uploadResult.fileSize,
        status: "available",
        backupMode,
        encrypted: shouldEncrypt,
        tables,
        totalRecords: parseInt(totalRecords, 10),
        checksum: checksum || null,
        deviceInfo,
        expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000), // 90 days
      })
      .returning();

    return NextResponse.json(
      {
        success: true,
        backup: {
          id: backup.id,
          fileName: backup.fileName,
          fileSize: backup.fileSize,
          status: backup.status,
          backupMode: backup.backupMode,
          totalRecords: backup.totalRecords,
          createdAt: backup.createdAt,
        },
        ...(ignoredTables.length ? { ignoredTables } : {}),
      },
      { status: 201 },
    );
  } catch (error) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error("Backup upload error:", error);
    return NextResponse.json(
      { message: "Failed to upload backup" },
      { status: 500 },
    );
  }
}
