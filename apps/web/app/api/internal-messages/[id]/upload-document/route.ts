// apps/web/app/api/internal-messages/[id]/upload-document/route.ts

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
 * POST /api/internal-messages/[id]/upload-document
 *
 * Uploads a document file to RustFS object storage for internal messaging.
 * Requires authentication via session or JWT token.
 *
 * Uses the shared StorageService for consistent upload handling.
 * See: apps/web/lib/storage/storage-service.ts
 *
 * @param id - Thread ID (from URL path)
 * @body FormData with 'file' field
 * @returns File path, signed URL, and metadata
 *
 * @example
 * curl -X POST http://localhost:3000/api/internal-messages/thread123/upload-document \
 *   -H "Authorization: Bearer TOKEN" \
 *   -F "file=@document.pdf"
 *
 * Response:
 * {
 *   "filePath": "dev/internal-messages-documents/thread123/2024-01-15T10-30-00-document.pdf",
 *   "signedUrl": "https://emr.example.org/api/media/file/<ticket>/<name>",
 *   "fileName": "document.pdf",
 *   "fileSize": 12345,
 *   "contentType": "application/pdf"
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

    // Parse form data, reading no more of the request than a document may be.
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
    const checked = await checkUploadedFile(file, UPLOAD_TAKES.document);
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

    // Build base path for internal message documents
    // Format: internal-messages-documents/{threadId}
    // Environment prefix (dev/staging/prod) is added automatically by storage service
    const basePath = `internal-messages-documents/${sanitizedThreadId}`;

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
        sender: senderInfo,
        uploadedAt: new Date().toISOString(),
      },
      signedUrlExpiry: 3600, // 1 hour
    });

    console.log(
      "[upload-document] Document uploaded successfully:",
      result.filePath,
    );

    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error(
      "[upload-document] Error in internal-messages upload-document route:",
      error.message,
    );
    return NextResponse.json(
      { error: "Failed to upload document" },
      { status: 500 },
    );
  }
}
