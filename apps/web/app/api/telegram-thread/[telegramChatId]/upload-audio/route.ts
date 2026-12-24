// apps/web/app/api/telegram-thread/[telegramChatId]/upload-audio/route.ts

import { NextRequest, NextResponse } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import { verifySessionFromRequest } from "@/lib/dal";
import { denyUnlessThreadAccess } from "@/lib/telegram-thread-access";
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
 * POST /api/telegram-thread/[telegramChatId]/upload-audio
 *
 * Uploads an audio file to RustFS object storage and returns a signed URL.
 * Requires session authentication and includes sender information in metadata.
 *
 * Uses the shared StorageService for consistent upload handling.
 * See: apps/web/lib/storage/storage-service.ts
 *
 * @param telegramChatId - Telegram chat ID (from URL path)
 * @body FormData with 'file' and 'duration' fields
 * @returns File path, signed URL, and metadata
 *
 * @example
 * curl -X POST http://localhost:3000/api/telegram-thread/123456789/upload-audio \
 *   -H "Cookie: next-auth.session-token=..." \
 *   -F "file=@audio.ogg" \
 *   -F "duration=30"
 *
 * Response:
 * {
 *   "filePath": "dev/telegram/audio/123456789/2024-01-15T10-30-00-audio.ogg",
 *   "signedUrl": "https://emr.example.org/api/media/file/<ticket>/<name>",
 *   "fileName": "audio.ogg",
 *   "fileSize": 12345,
 *   "contentType": "audio/ogg"
 * }
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ telegramChatId: string }> },
) {
  const demoBlock = await demoBlockForUpload(req);
  if (demoBlock) return demoBlock;
  try {
    const { telegramChatId } = await context.params;

    console.log("[upload-audio] Upload request for chat ID:", telegramChatId);

    // Validate telegram chat ID
    if (!telegramChatId) {
      console.error("[upload-audio] Missing Telegram Chat ID");
      return NextResponse.json(
        { error: "Missing Telegram Chat ID" },
        { status: 400 },
      );
    }

    // Validate session authentication
    const session = await verifySessionFromRequest(req);
    if (!session) {
      console.warn("[upload-audio] Unauthorized - No session");
      return NextResponse.json(
        { error: "Unauthorized access. Please log in." },
        { status: 401 },
      );
    }

    const threadDenied = await denyUnlessThreadAccess(session, telegramChatId);
    if (threadDenied) return threadDenied;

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
      console.error("[upload-audio] File or duration is missing");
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

    console.log(
      "[upload-audio] File received:",
      file.type,
      "Duration:",
      duration,
      "Size:",
      file.size,
    );

    // Build sender info from session
    const { firstName, lastName, accountType } = session;
    const senderInfo =
      `${accountType || "User"}-${firstName || "Unknown"}-${lastName || "User"}`
        .trim()
        .replace(/\s+/g, "_");

    // Sanitize chat ID for use in file path
    const sanitizedChatId = telegramChatId.replace(/[^a-zA-Z0-9_-]/g, "");

    // Build base path for telegram audio
    // Format: telegram/audio/{chatId}
    // Environment prefix (dev/staging/prod) is added automatically by storage service
    const basePath = `telegram/audio/${sanitizedChatId}`;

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

    console.log("[upload-audio] Upload successful:", result.filePath);

    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error("[upload-audio] Error:", error.message);
    return NextResponse.json(
      { error: "Failed to upload audio" },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
