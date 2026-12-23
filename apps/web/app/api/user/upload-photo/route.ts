
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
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
import { db } from "@/db";
import { users } from "@/db/schema/users";
import { eq } from "drizzle-orm";
import { demoBlockedResponse } from "@/lib/demo/http";

/**
 * POST /api/user/upload-photo
 *
 * Uploads a user profile photo to RustFS object storage and updates the user record.
 * Requires authentication.
 *
 * @body FormData with 'file' field
 * @returns File path, signed URL, and metadata
 */
export async function POST(req: NextRequest) {
  const demoBlock = await demoBlockForUpload(req);
  if (demoBlock) return demoBlock;
  try {
    // Verify authentication
    const session = await verifySessionFromRequest(req);

    if (!session || !session.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = session.userId;
    const lastName = session.lastName || "User";

    // Parse form data, reading no more of the request than a photo may be.
    const limit = uploadLimit("photo");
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
    const checked = await checkUploadedFile(file, UPLOAD_TAKES.photo);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.message }, { status: checked.status });
    }

    console.log("[user-upload-photo] File received:", file.name, "size:", file.size);

    // Build base path for user photos
    // Format: user_pictures/{userId}_{lastName}
    const basePath = `user_pictures/${userId}_${lastName}`;

    // Upload using shared storage service
    const result = await storageService.upload({
      file,
      fileName: file.name, // The service will append a timestamp
      contentType: checked.contentType,
      basePath,
      metadata: {
        userId,
        uploadedBy: `${session.firstName} ${session.lastName}`,
        uploadedAt: new Date().toISOString(),
      },
      signedUrlExpiry: 3600, // 1 hour
    });

    console.log("[user-upload-photo] File uploaded successfully:", result.filePath);

    // Update the user's image URL in database
    // We store the file path (key) so we can generate fresh signed URLs on demand
    await db
      .update(users)
      .set({ 
        image: result.filePath,
        updatedAt: new Date()
      })
      .where(eq(users.id, userId));

    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error(
      "[user-upload-photo] Error in user upload-photo route:",
      error.message
    );
    return NextResponse.json(
      { error: "Failed to upload photo" },
      { status: 500 }
    );
  }
}
