// apps/web/app/api/notifications/admin/upload-image/route.ts
import { NextRequest, NextResponse } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import { verifySessionFromRequest } from "@/lib/dal";
import { storageService } from "@/lib/storage";
import { UPLOAD_TAKES, checkUploadedFile, uploadBody } from "@/lib/storage/fileRules";
import { demoBlockedResponse } from "@/lib/demo/http";

export const dynamic = "force-dynamic";

const ALLOWED_TYPES = [
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
];
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const TOO_LARGE = "File too large. Maximum size is 10MB";
const WRONG_TYPE = "Invalid file type. Allowed: PNG, JPG, WebP";

export async function POST(request: NextRequest) {
  const demoBlock = await demoBlockForUpload(request);
  if (demoBlock) return demoBlock;
  try {
    const session = await verifySessionFromRequest(request);

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!session.isAdmin) {
      return NextResponse.json(
        { error: "Admin access required" },
        { status: 403 },
      );
    }

    // No more of the request is read than one file of MAX_FILE_SIZE needs.
    const upload = await uploadBody(request, { maxBytes: MAX_FILE_SIZE, tooLargeMessage: TOO_LARGE });
    if (!upload.ok) {
      return NextResponse.json({ error: upload.message }, { status: 400 });
    }
    const formData = await upload.body.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 },
      );
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: WRONG_TYPE },
        { status: 400 },
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: TOO_LARGE },
        { status: 400 },
      );
    }

    // The type is read from the file's content. What the client stated is not stored.
    const checked = await checkUploadedFile(file, UPLOAD_TAKES.photo);
    if (!checked.ok) {
      return NextResponse.json({ error: WRONG_TYPE }, { status: 400 });
    }

    const basePath = "admin-notifications";

    const result = await storageService.upload({
      file,
      fileName: file.name,
      contentType: checked.contentType,
      basePath,
      metadata: {
        uploadedBy: session.userId,
        purpose: "admin-notification-image",
      },
    });

    return NextResponse.json(
      {
        filePath: result.filePath,
        fileName: result.fileName,
        fileSize: result.fileSize,
        contentType: result.contentType,
      },
      { status: 201 },
    );
  } catch (error) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error("Error uploading admin notification image:", error);
    return NextResponse.json(
      { error: "Failed to upload image" },
      { status: 500 },
    );
  }
}
