// apps/web/app/api/admin/POST/backups/[id]/download-encrypted/route.ts
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { db } from "@/db";
import { backups } from "@/db/schema";
import { eq } from "drizzle-orm";
import { verifySessionFromRequest } from "@/lib/dal";
import { storageService } from "@/lib/storage";
import { storedFileResponse } from "@/lib/storage/fileResponse";
import { decryptBackup, encryptBackup } from "@/lib/backup/encryptionService";
import { BACKUP_MIN_PASSPHRASE_LENGTH, BACKUP_FILE_EXTENSION } from "@firstline/shared/backup";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session || !session.isAdmin) {
      return NextResponse.json(
        { message: "Unauthorized access" },
        { status: 403 },
      );
    }

    const { id } = await params;
    const body = await request.json();
    const { passphrase } = body;

    if (!passphrase || passphrase.length < BACKUP_MIN_PASSPHRASE_LENGTH) {
      return NextResponse.json(
        { message: `Passphrase must be at least ${BACKUP_MIN_PASSPHRASE_LENGTH} characters` },
        { status: 400 },
      );
    }

    // Fetch backup
    const [backup] = await db
      .select()
      .from(backups)
      .where(eq(backups.id, id))
      .limit(1);

    if (!backup) {
      return NextResponse.json({ message: "Backup not found" }, { status: 404 });
    }

    if (backup.status !== "available" || !backup.filePath) {
      return NextResponse.json(
        { message: "Backup is not available for download" },
        { status: 400 },
      );
    }

    // Read the stored backup (in memory, as before)
    const storedBytes = await storageService.readObjectBytes(backup.filePath);

    // An encrypted backup is handed over as stored: encrypting it again made a file nothing can
    // restore. The passphrase must be the one it was made with, which is what restoring it will
    // ask for. A plain backup is encrypted with the passphrase given.
    let fileBytes: Buffer;
    if (backup.encrypted) {
      try {
        decryptBackup(storedBytes, passphrase);
      } catch {
        return NextResponse.json(
          { message: "This backup is already encrypted. Enter the passphrase it was made with." },
          { status: 400 },
        );
      }
      fileBytes = storedBytes;
    } else {
      fileBytes = encryptBackup(storedBytes, passphrase);
    }

    // Build filename: the stored name without its extension (.json or .firstline-backup), then ours
    const baseName = backup.fileName?.replace(/\.(json|firstline-backup)$/i, "") || "backup";
    const downloadName = `${baseName}${BACKUP_FILE_EXTENSION}`;

    return storedFileResponse(new Uint8Array(fileBytes), {
      fileName: downloadName,
      file: { made: "backup-copy" },
      size: fileBytes.length,
      cacheControl: "no-store",
    });
  } catch (error) {
    console.error("Download encrypted backup error:", error);
    return NextResponse.json(
      { message: "Failed to download encrypted backup" },
      { status: 500 },
    );
  }
}
