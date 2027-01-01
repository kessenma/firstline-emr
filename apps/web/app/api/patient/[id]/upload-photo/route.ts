// apps/web/app/api/patient/[id]/upload-photo/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import { verifySessionFromRequest } from "@/lib/dal";
import { denyUnlessChartAccess } from "@/lib/patient/chartAccessDb";
import { storageService } from "@/lib/storage";
import {
  UPLOAD_TAKES,
  UPLOAD_TOO_LARGE_STATUS,
  checkUploadedFile,
  uploadBody,
  uploadLimit,
} from "@/lib/storage/fileRules";
import { db } from "@/db";
import { patients, patientMedia, PATIENT_MEDIA_SOURCE } from "@/db/schema";
import { eq } from "drizzle-orm";
import { demoBlockedResponse } from "@/lib/demo/http";
import { paperPageOf } from "@/lib/anesthesia/paperPage";

// UUID validation regex
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST /api/patient/[id]/upload-photo
 *
 * Uploads a patient photo to RustFS object storage and saves metadata to database.
 * Requires authentication via session or JWT token.
 *
 * Uses the shared StorageService for consistent upload handling.
 * See: apps/web/lib/storage/storage-service.ts
 *
 * @param id - Patient ID (UUID, from URL path)
 * @body FormData with 'file' field. A photo of a paper anesthesia record also sends
 *   'source' = anesthesia_paper and 'caseId' (lib/anesthesia/paperPage.ts says who may).
 * @returns File path, signed URL, and metadata
 *
 * @example
 * curl -X POST http://localhost:3000/api/patient/123e4567-e89b-12d3-a456-426614174000/upload-photo \
 *   -H "Authorization: Bearer TOKEN" \
 *   -F "file=@photo.jpg"
 *
 * Response:
 * {
 *   "filePath": "dev/patient-photos/123e4567-e89b-12d3-a456-426614174000/2024-01-15T10-30-00-photo.jpg",
 *   "signedUrl": "https://emr.example.org/api/media/file/<ticket>/<name>",
 *   "fileName": "photo.jpg",
 *   "fileSize": 12345,
 *   "contentType": "image/jpeg"
 * }
 */
export async function POST(req: NextRequest) {
  const demoBlock = await demoBlockForUpload(req);
  if (demoBlock) return demoBlock;
  try {
    // Verify authentication (supports both NextAuth sessions and JWT tokens)
    const session = await verifySessionFromRequest(req);

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Extract patient ID from pathname
    const pathnameParts = req.nextUrl.pathname.split("/");
    const patientId = pathnameParts[pathnameParts.length - 2];

    console.log("[upload-photo] Uploading photo for patient:", patientId);

    if (!patientId) {
      return NextResponse.json(
        { error: "Missing patient ID" },
        { status: 400 },
      );
    }

    // Validate UUID format
    if (!UUID_REGEX.test(patientId)) {
      return NextResponse.json(
        { error: "Invalid patient ID format" },
        { status: 400 },
      );
    }

    const denied = await denyUnlessChartAccess(session, patientId, req);
    if (denied) return denied;

    // Verify patient exists
    const patient = await db
      .select({ id: patients.id })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);

    if (!patient || patient.length === 0) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 });
    }

    // Parse form data, reading no more of the request than a chart file (a photo or a scanned document) may be.
    const limit = uploadLimit("document");
    const upload = await uploadBody(req, limit);
    if (!upload.ok) {
      return NextResponse.json({ error: upload.message }, { status: upload.status });
    }
    const formData = await upload.body.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "File is missing" }, { status: 400 });
    }

    if (file.size > limit.maxBytes) {
      return NextResponse.json(
        { error: limit.tooLargeMessage },
        { status: UPLOAD_TOO_LARGE_STATUS },
      );
    }

    // The type is read from the file's content. What the client stated is not stored.
    const checked = await checkUploadedFile(file, UPLOAD_TAKES.photoOrPdf);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.message }, { status: checked.status });
    }

    // A page of a paper anesthesia record names its case; any other upload is as before.
    const paper = await paperPageOf(formData, session, patientId, req);
    if (!paper.ok) return paper.response;

    console.log("[upload-photo] File received:", file.name, "size:", file.size);

    // Build base path for patient media
    // Format: patient-media/{patientId}
    // Environment prefix (dev/staging/prod) is added automatically by storage service
    const basePath = `patient-media/${patientId}`;

    // Upload using shared storage service
    // This handles:
    // - Environment prefixing (dev/staging/prod)
    // - File name sanitization and timestamping
    // - Upload to RustFS
    // - Signed URL generation
    // - Error handling
    const result = await storageService.upload({
      file,
      fileName: file.name,
      contentType: checked.contentType,
      basePath,
      metadata: {
        patientId,
        uploadedBy: `${session.firstName} ${session.lastName}`,
        uploadedAt: new Date().toISOString(),
      },
      signedUrlExpiry: 3600, // 1 hour
    });

    console.log("[upload-photo] File uploaded successfully:", result.filePath);

    // Store the file path in database (patientMedia table)
    const mediaRecord = await db
      .insert(patientMedia)
      .values({
        patientId: patientId,
        url: result.filePath,
        contentType: checked.contentType,
        source: paper.source ?? PATIENT_MEDIA_SOURCE.UPLOAD,
        ...(paper.caseId ? { caseId: paper.caseId } : {}),
        uploadedAt: new Date(),
      })
      .returning();

    console.log(
      "[upload-photo] Media record created in database:",
      mediaRecord[0].id,
    );

    // `mediaId` is additive to the UploadResult shape: the client needs it to
    // address this photo for deletion without refetching the whole chart.
    return NextResponse.json(
      { ...result, mediaId: mediaRecord[0].id },
      { status: 200 },
    );
  } catch (error: any) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(
      "[upload-photo] Error in patient upload-photo route:",
      errorMessage,
      error.stack,
    );
    return NextResponse.json(
      {
        error: "Failed to upload photo",
        ...(process.env.NODE_ENV === "development" && { details: errorMessage }),
      },
      { status: 500 },
    );
  }
}
