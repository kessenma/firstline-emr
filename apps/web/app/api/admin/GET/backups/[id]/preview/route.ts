// apps/web/app/api/admin/GET/backups/[id]/preview/route.ts
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { db } from "@/db";
import { backups } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getPool } from "@/db/connection";
import { verifySessionFromRequest } from "@/lib/dal";
import { storageService } from "@/lib/storage";
import { TABLE_COLUMN_MAPS } from "@/lib/backup/columnMaps";
import { BackupFileError, storedBackupSource } from "@/lib/backup/stream/backupFile";
import { previewBackupFile } from "@/lib/backup/stream/preview";
import type { RestorePreviewTable } from "@firstline/shared/admin";

/** How many of these ids the table has (only tables a backup can restore). */
async function countExistingIds(tableName: string, ids: unknown[]): Promise<number> {
  if (!TABLE_COLUMN_MAPS[tableName]) return 0;
  // One array parameter (a drizzle sql template would spread the array into
  // one parameter per id, which Postgres can't cast to uuid[]).
  const { rows } = await getPool().query(
    `SELECT count(*)::int AS count FROM "${tableName}" WHERE id = ANY($1::uuid[])`,
    [ids],
  );
  return Number(rows[0]?.count ?? 0) || 0;
}

export async function GET(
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

    // Fetch backup record
    const [backup] = await db
      .select()
      .from(backups)
      .where(eq(backups.id, id))
      .limit(1);

    if (!backup) {
      return NextResponse.json(
        { message: "Backup not found" },
        { status: 404 },
      );
    }

    if (backup.status !== "available") {
      return NextResponse.json(
        { message: "Backup is not available for preview" },
        { status: 400 },
      );
    }

    // Handle encrypted backups — passphrase comes from X-Backup-Passphrase header
    const passphrase = backup.encrypted ? request.headers.get("X-Backup-Passphrase") : null;
    if (backup.encrypted && !passphrase) {
      return NextResponse.json(
        { message: "This backup is encrypted. Provide passphrase via X-Backup-Passphrase header.", encrypted: true },
        { status: 400 },
      );
    }

    // Read the file from storage as a stream, counting per table how many of
    // its ids are already here, a batch of ids at a time.
    let tables: RestorePreviewTable[];
    try {
      tables = await previewBackupFile(
        storedBackupSource(storageService, backup.filePath, passphrase),
        countExistingIds,
      );
    } catch (err) {
      if (err instanceof BackupFileError) {
        return NextResponse.json({ message: err.message }, { status: 400 });
      }
      throw err;
    }

    return NextResponse.json({
      backupId: id,
      tables,
    });
  } catch (error) {
    console.error("Preview backup error:", error);
    return NextResponse.json(
      { message: "Failed to generate preview" },
      { status: 500 },
    );
  }
}
