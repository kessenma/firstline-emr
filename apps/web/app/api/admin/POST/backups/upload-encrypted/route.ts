// apps/web/app/api/admin/POST/backups/upload-encrypted/route.ts
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import crypto from "crypto";
import { db } from "@/db";
import { backups } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { storageService } from "@/lib/storage";
import { decryptBackup } from "@/lib/backup/encryptionService";
import {
  type BackupTableManifest,
  type BackupMode,
  type BackupDeviceInfo,
} from "@firstline/shared/admin";
import { backupTablesFor } from "@/lib/backup/tables";
import { enumValueProblem } from "@/lib/enumField";
import { BACKUP_MIN_PASSPHRASE_LENGTH } from "@firstline/shared/backup";
import { demoBlockedResponse } from "@/lib/demo/http";
import { BodyTooLargeError, boundedBody } from "@/lib/backup/parts/body";
import { singleUploadMaxBytes } from "@/lib/backup/parts/config";
import { formatBytes } from "@/lib/backup/parts/limits";
import { BackupScanError, type BackupSummary } from "@/lib/backup/parts/jsonScan";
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
    const passphrase = formData.get("passphrase") as string | null;

    if (!file || !passphrase) {
      return NextResponse.json(
        { message: "Missing required fields: file, passphrase" },
        { status: 400 },
      );
    }

    if (passphrase.length < BACKUP_MIN_PASSPHRASE_LENGTH) {
      return NextResponse.json(
        { message: `Passphrase must be at least ${BACKUP_MIN_PASSPHRASE_LENGTH} characters` },
        { status: 400 },
      );
    }

    // Read encrypted file
    const encryptedBuffer = Buffer.from(await file.arrayBuffer());

    // Decrypt
    let jsonBuffer: Buffer;
    try {
      jsonBuffer = decryptBackup(encryptedBuffer, passphrase);
    } catch (err: any) {
      return NextResponse.json(
        { message: err.message || "Decryption failed" },
        { status: 400 },
      );
    }

    // Validate JSON structure (read in place: a parsed copy would take
    // several times the file's size in memory)
    let summary: BackupSummary;
    try {
      summary = summarizeBackupBytes(jsonBuffer).summary;
    } catch (err) {
      if (!(err instanceof BackupScanError)) throw err;
      return NextResponse.json(
        {
          message: err.message.startsWith("Invalid backup format")
            ? "Invalid backup format: missing version or tables"
            : "Decrypted content is not valid JSON",
        },
        { status: 400 },
      );
    }

    // Extract manifest from the backup JSON
    const backupMode: BackupMode = (summary.backupMode as BackupMode) || "clinical";
    // backupMode goes into an enum column: a value outside the database's list is a 400 that
    // names the field (lib/enumField.ts), before the file is stored, not a 500 after it.
    const modeProblem = enumValueProblem("backupMode", backupMode, backups.backupMode);
    if (modeProblem) {
      return NextResponse.json({ message: modeProblem, field: "backupMode" }, { status: 400 });
    }
    const allowedTables = backupTablesFor(backupMode);

    const tables: BackupTableManifest[] = summary.tables
      .filter((t) => allowedTables.includes(t.tableName))
      .map((t) => ({
        tableName: t.tableName,
        recordCount: t.recordCount,
        columns: t.columns,
      }));

    const totalRecords = tables.reduce((sum, t) => sum + t.recordCount, 0);

    // Compute checksum of the decrypted JSON
    const checksum = crypto
      .createHash("sha256")
      .update(jsonBuffer)
      .digest("hex");

    // Upload decrypted JSON to S3 (stored unencrypted in S3, encryption is for transit)
    const uploadResult = await storageService.upload({
      file: jsonBuffer,
      fileName: `backup-${Date.now()}.json`,
      contentType: "application/json",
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
        tables,
        totalRecords,
        checksum,
        deviceInfo: summary.deviceInfo as BackupDeviceInfo | undefined,
        expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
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
          tables,
          createdAt: backup.createdAt,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error("Encrypted backup upload error:", error);
    return NextResponse.json(
      { message: "Failed to upload encrypted backup" },
      { status: 500 },
    );
  }
}
