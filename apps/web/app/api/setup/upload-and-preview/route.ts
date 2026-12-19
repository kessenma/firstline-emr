// apps/web/app/api/setup/upload-and-preview/route.ts
// Accepts an encrypted .firstline-backup file + passphrase, decrypts, validates,
// stores temporarily, and returns a preview of the backup contents.
// The setup code comes in the X-Setup-Code header; the file is capped at
// BACKUP_SINGLE_UPLOAD_MAX_MB (larger backups go through the admin dashboard).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import crypto from "crypto";
import { db } from "@/db";
import { users } from "@/db/schema";
import { count } from "drizzle-orm";
import { readSetupUpload, setupTempKey } from "@/lib/setup/uploadGate";
import { singleUploadMaxBytes } from "@/lib/backup/parts/config";
import { decryptBackup } from "@/lib/backup/encryptionService";
import { BackupScanError, type BackupSummary } from "@/lib/backup/parts/jsonScan";
import { summarizeBackupBytes } from "@/lib/backup/stream/backupFile";
import { storageService } from "@/lib/storage";
import { BACKUP_MIN_PASSPHRASE_LENGTH } from "@firstline/shared/backup";
import {
  CLINICAL_BACKUP_TABLES,
  FULL_MIGRATION_TABLES,
} from "@firstline/shared/admin";
import { demoBlockedResponse } from "@/lib/demo/http";

export async function POST(request: Request) {
  const demoBlock = await demoBlockForUpload(request);
  if (demoBlock) return demoBlock;
  try {
    // Empty database, setup code (header) and size cap, all before the body is read.
    const gate = await readSetupUpload(request, {
      userCount: async () => {
        const [{ count: userCount }] = await db.select({ count: count() }).from(users);
        return userCount;
      },
      maxBytes: singleUploadMaxBytes(),
    });
    if (!gate.ok) {
      return NextResponse.json(gate.body, { status: gate.status });
    }
    const formData = await gate.body.formData();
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

    // Read and decrypt
    const encryptedBuffer = Buffer.from(await file.arrayBuffer());

    let jsonBuffer: Buffer;
    try {
      jsonBuffer = decryptBackup(encryptedBuffer, passphrase);
    } catch (err: any) {
      return NextResponse.json(
        { message: err.message || "Decryption failed — wrong passphrase?" },
        { status: 400 },
      );
    }

    // Read the JSON in place (a parsed copy would take several times the
    // file's size in memory); only users and admins are kept, for the summary.
    let summary: BackupSummary;
    let kept: Map<string, unknown[]>;
    try {
      ({ summary, records: kept } = summarizeBackupBytes(jsonBuffer, ["users", "admins"]));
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

    // Store the decrypted JSON temporarily in S3 with a setup token, at the
    // exact key /api/setup/restore reads (setupTempKey).
    const setupToken = crypto.randomUUID();
    await storageService.putObjectAt(
      setupTempKey(storageService.getEnvironmentPrefix(), setupToken),
      jsonBuffer,
      "application/json",
    );

    // Build preview
    const backupMode = summary.backupMode || "clinical";
    const allowedTables =
      backupMode === "full_migration"
        ? (FULL_MIGRATION_TABLES as readonly string[])
        : (CLINICAL_BACKUP_TABLES as readonly string[]);

    const tables = summary.tables
      .filter((t) => allowedTables.includes(t.tableName))
      .map((t) => ({
        tableName: t.tableName,
        recordCount: t.recordCount,
        columns: t.columns,
      }));

    const totalRecords = tables.reduce((sum, t) => sum + t.recordCount, 0);

    // Extract user/admin summary for preview
    const usersInBackup = (kept.get("users") ?? []) as any[];
    const adminsInBackup = (kept.get("admins") ?? []) as any[];
    const adminUserIds = new Set(
      adminsInBackup.map((a: any) => a.user_id || a.userId),
    );

    const userSummary = usersInBackup.map((u: any) => ({
      id: u.id,
      firstName: u.first_name || u.firstName,
      lastName: u.last_name || u.lastName,
      email: u.email,
      accountType: u.account_type || u.accountType,
      isAdmin: adminUserIds.has(u.id),
    }));

    return NextResponse.json({
      setupToken,
      backupMode,
      createdAt: summary.createdAt,
      deviceInfo: summary.deviceInfo,
      tables,
      totalRecords,
      userSummary,
      adminCount: adminsInBackup.length,
    });
  } catch (error) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error("Setup upload-and-preview error:", error);
    return NextResponse.json(
      { message: "Failed to process backup file" },
      { status: 500 },
    );
  }
}
