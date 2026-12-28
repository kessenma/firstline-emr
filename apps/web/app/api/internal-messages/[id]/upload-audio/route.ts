// apps/web/app/api/internal-messages/[id]/upload-audio/route.ts

import { NextRequest, NextResponse } from "next/server";
import { denyUnlessInternalMember } from "@/lib/internal-messages-helpers";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import { verifySessionFromRequest } from "@/lib/dal";
import { storageService } from "@/lib/storage";
import {
  UPLOAD_TAKES,
  UPLOAD_TOO_LARGE_STATUS,
  checkUploadedFile,
  uploadBody,
  uploadLimit,
} from "@/lib/storage/fileRules";
import { demoBlockedResponse } from "@/lib/demo/http";

/**
 * POST /api/internal-messages/[id]/upload-audio
 *
 * Uploads an audio file to RustFS object storage for internal messaging.
 * Requires authentication via session or JWT token.
 *
 * Uses the shared StorageService for consistent upload handling.
 * See: apps/web/lib/storage/storage-service.ts
 *
 * @param id - Thread ID (from URL path)
 * @body FormData with 'file' and 'duration' fields
 * @returns File path, signed URL, and metadata
 *
 * @example
 * curl -X POST http://localhost:3000/api/internal-messages/thread123/upload-audio \
 *   -H "Authorization: Bearer TOKEN" \
 *   -F "file=@audio.ogg" \
 *   -F "duration=30"
 *
 * Response:
 * {
 *   "filePath": "dev/internal-messages-audio/thread123/2024-01-15T10-30-00-audio.ogg",
 *   "signedUrl": "https://emr.example.org/api/media/file/<ticket>/<name>",
 *   "fileName": "audio.ogg",
 *   "fileSize": 12345,
 *   "contentType": "audio/ogg"
 * }
 */
export async function POST(req: NextRequest) {
  const demoBlock = await demoBlockForUpload(req);
  if (demoBlock) return demoBlock;
  try {
    // Extract thread ID from request URL
    const pathnameParts = req.nextUrl.pathname.split("/");
    const threadId = pathnameParts[pathnameParts.length - 2];

    if (!threadId) {
      return NextResponse.json({ error: "Missing Thread ID" }, { status: 400 });
    }

    // Verify authentication (supports both NextAuth sessions and JWT tokens)
    const session = await verifySessionFromRequest(req);

    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized access. Please log in." },
        { status: 401 },
      );
    }

    // Only people in the conversation now add files to it.
    const notMember = await denyUnlessInternalMember(session, threadId);
    if (notMember) return notMember;

    // Parse form data, reading no more of the request than a recording may be.
    const limit = uploadLimit("audio");
    const upload = await uploadBody(req, limit);
    if (!upload.ok) {
      return NextResponse.json({ error: upload.message }, { status: upload.status });
    }
    const formData = await upload.body.formData();
    const file = formData.get("file") as File | null;
    const duration = formData.get("duration") as string;

    if (!file || !duration) {
      return NextResponse.json(
        { error: "File or duration is missing" },
        { status: 400 },
      );
    }

    if (file.size > limit.maxBytes) {
      return NextResponse.json(
        { error: limit.tooLargeMessage },
        { status: UPLOAD_TOO_LARGE_STATUS },
      );
    }

    // The type is read from the file's content. What the client stated is not stored.
    const checked = await checkUploadedFile(file, UPLOAD_TAKES.audio);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.message }, { status: checked.status });
    }

    // Build sender info from session
    const { firstName, lastName, accountType } = session;
    const senderInfo = `${accountType}-${firstName}-${lastName}`
      .trim()
      .replace(/\s+/g, "_");

    // Sanitize thread ID for use in file path
    const sanitizedThreadId = threadId.replace(/[^a-zA-Z0-9_-]/g, "");

    // Build base path for internal message audio
    // Format: internal-messages-audio/{threadId}
    // Environment prefix (dev/staging/prod) is added automatically by storage service
    const basePath = `internal-messages-audio/${sanitizedThreadId}`;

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
        duration,
        sender: senderInfo,
        uploadedAt: new Date().toISOString(),
      },
      signedUrlExpiry: 3600, // 1 hour
    });

    console.log("[upload-audio] Audio uploaded successfully:", result.filePath);

    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error(
      "[upload-audio] Error in internal-messages upload-audio route:",
      error.message,
    );
    return NextResponse.json(
      { error: "Failed to upload audio" },
      { status: 500 },
    );
  }
}
