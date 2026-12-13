// lib/fhir/jobs/files.ts
// Uploaded import files and produced export files in object storage. An upload is kept only
// while its job needs it (Privacy edge case): deleted when the job finishes, fails, is cancelled
// or undone, and in any case after UPLOAD_RETENTION_DAYS (checked on the next job list call; there
// is no scheduler). Export files follow the same retention; their download links last 1 hour.

import { and, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { storageService } from "@/lib/storage";
import { fhirJobs, type FhirJob } from "@/db/schema/dataExchange";
import { UPLOAD_RETENTION_DAYS } from "./api";
import type { JobReport } from "./types";
import type { JobsDb } from "./runner";

export const DOWNLOAD_LINK_SECONDS = 60 * 60;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Object storage is optional for the app to boot; these features need it. */
export function storageConfigured(): boolean {
  return [
    "OBJECT_STORAGE_ENDPOINT",
    "OBJECT_STORAGE_KEY",
    "OBJECT_STORAGE_SECRET",
    "OBJECT_STORAGE_BUCKET",
  ].every((name) => !!process.env[name]);
}

const UPLOAD_TYPES: Record<string, string> = {
  ".json": "application/fhir+json",
  ".ndjson": "application/fhir+ndjson",
  ".zip": "application/zip",
};

/** ".json" | ".ndjson" | ".zip", or null for anything else. */
export function uploadExtension(fileName: string): string | null {
  // The parser tells formats apart by their first bytes; gzip (.gz) holds gzipped NDJSON.
  const m = /\.(json|ndjson|zip|gz)$/i.exec(fileName.trim());
  return m ? `.${m[1].toLowerCase()}` : null;
}

/**
 * Store an uploaded file under the job's id. The object name is neutral (the admin's file name
 * stays on the job row only), so storage logs never carry it.
 */
export async function storeUpload(jobId: string, file: File, ext: string): Promise<string> {
  const result = await storageService.upload({
    file,
    fileName: `upload${ext}`,
    contentType: UPLOAD_TYPES[ext] ?? "application/octet-stream",
    basePath: `data-exchange/uploads/${jobId}`,
  });
  return result.filePath;
}

export async function deleteObjectQuietly(key: string): Promise<void> {
  try {
    await storageService.deleteObject(key);
  } catch {
    console.error("[fhir-jobs] could not delete a stored file");
  }
}

/**
 * Delete the job's uploaded file, if it still has one, and clear the key. Objects named after
 * the upload (the import's staged plan, `<fileKey>.plan.ndjson`) go with it.
 */
export async function deleteJobUpload(db: JobsDb, job: Pick<FhirJob, "id" | "fileKey">) {
  if (!job.fileKey) return;
  await deleteObjectQuietly(job.fileKey);
  if (job.fileKey.includes(`/${job.id}/`)) {
    try {
      await storageService.deleteByPrefix(job.fileKey);
    } catch {
      console.error("[fhir-jobs] could not delete files staged next to an upload");
    }
  }
  await db
    .update(fhirJobs)
    .set({ fileKey: null })
    .where(and(eq(fhirJobs.id, job.id), eq(fhirJobs.fileKey, job.fileKey)));
}

/**
 * The export step's own object prefix from its cursor (it holds parts of an unfinished type),
 * only when it is clearly this job's folder.
 */
export function exportPrefixOf(job: Pick<FhirJob, "id" | "cursor">): string | null {
  const prefix = job.cursor?.prefix;
  if (typeof prefix !== "string") return null;
  return prefix.endsWith(`/${job.id}/`) ? prefix : null;
}

/** Delete an export job's files (and unfinished parts) and say so in its report. */
export async function deleteExportFiles(
  db: JobsDb,
  job: Pick<FhirJob, "id" | "report" | "fileKey" | "cursor">,
  note: string,
) {
  const report = job.report as JobReport | null;
  const files = report?.files ?? [];
  for (const f of files) if (f.key) await deleteObjectQuietly(f.key);
  if (job.fileKey) await deleteObjectQuietly(job.fileKey);
  const prefix = exportPrefixOf(job);
  if (prefix) {
    try {
      await storageService.deleteByPrefix(prefix);
    } catch {
      console.error("[fhir-jobs] could not delete an export folder");
    }
  }
  if (files.length === 0 && !job.fileKey) return;
  const next: JobReport = {
    ...(report ?? { byType: {} }),
    files: [],
    notes: [...(report?.notes ?? []), note],
  };
  await db
    .update(fhirJobs)
    .set({ report: next as unknown as Record<string, unknown>, fileKey: null })
    .where(eq(fhirJobs.id, job.id));
}

const UNFINISHED = ["queued", "running", "awaiting_confirmation", "applying"] as const;

/**
 * Remove files older than the retention period. An import still waiting for its file can't go
 * on without it, so it is marked failed with a reason the admin can act on.
 */
export async function sweepExpiredFiles(db: JobsDb, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - UPLOAD_RETENTION_DAYS * DAY_MS);
  let removed = 0;

  const uploads = await db
    .select()
    .from(fhirJobs)
    .where(
      and(
        inArray(fhirJobs.kind, ["import_file", "pull"]),
        isNotNull(fhirJobs.fileKey),
        lt(fhirJobs.createdAt, cutoff),
      ),
    )
    .limit(100);
  for (const job of uploads) {
    await deleteJobUpload(db, job);
    removed++;
    if ((UNFINISHED as readonly string[]).includes(job.status)) {
      await db
        .update(fhirJobs)
        .set({
          status: "failed",
          error:
            job.kind === "pull"
              ? `The pulled files were deleted after ${UPLOAD_RETENTION_DAYS} days. Start a new pull.`
              : `The uploaded file was deleted after ${UPLOAD_RETENTION_DAYS} days. Upload it again to import it.`,
          finishedAt: now,
          lockedUntil: null,
          updatedAt: now,
        })
        .where(and(eq(fhirJobs.id, job.id), inArray(fhirJobs.status, [...UNFINISHED])));
    }
  }

  const exports = await db
    .select()
    .from(fhirJobs)
    .where(
      and(
        eq(fhirJobs.kind, "export_all"),
        inArray(fhirJobs.status, ["done", "failed", "cancelled"]),
        lt(sql`coalesce(${fhirJobs.finishedAt}, ${fhirJobs.createdAt})`, cutoff),
        sql`(${fhirJobs.fileKey} is not null or jsonb_array_length(coalesce(${fhirJobs.report} -> 'files', '[]'::jsonb)) > 0)`,
      ),
    )
    .limit(100);
  for (const job of exports) {
    await deleteExportFiles(
      db,
      job,
      `Files deleted after ${UPLOAD_RETENTION_DAYS} days. Start a new export to download again.`,
    );
    removed++;
  }
  return removed;
}

export async function signedDownloadLink(key: string): Promise<string> {
  return storageService.getSignedUrl(key, DOWNLOAD_LINK_SECONDS);
}
