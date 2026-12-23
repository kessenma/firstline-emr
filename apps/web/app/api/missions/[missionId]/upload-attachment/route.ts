export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import { db } from "@/db";
import { missionAttachments } from "@/db/schema/missionAttachments";
import { storageService } from "@/lib/storage";
import { UPLOAD_TAKES, checkUploadedFile, uploadBody } from "@/lib/storage/fileRules";
import { verifySessionFromRequest } from "@/lib/dal";
import { demoBlockedResponse } from "@/lib/demo/http";

const ALLOWED_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
];
const MAX_SIZE = 10 * 1024 * 1024; // 10MB
const TOO_LARGE = "File size too large. Maximum size is 10MB.";
const WRONG_TYPE = "Invalid file type. Only PDF, PNG, and JPG files are allowed.";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ missionId: string }> },
) {
  const demoBlock = await demoBlockForUpload(request);
  if (demoBlock) return demoBlock;
  try {
    const session = await verifySessionFromRequest(request);
    if (!session || !session.isAdmin) {
      return NextResponse.json(
        { message: "Unauthorized access" },
        { status: 403 },
      );
    }

    const { missionId } = await params;
    // No more of the request is read than one file of MAX_SIZE needs.
    const upload = await uploadBody(request, { maxBytes: MAX_SIZE, tooLargeMessage: TOO_LARGE });
    if (!upload.ok) {
      return NextResponse.json({ message: upload.message }, { status: 400 });
    }
    const formData = await upload.body.formData();
    const file = formData.get("file") as File | null;
    const displayName = formData.get("displayName") as string | null;

    if (!file) {
      return NextResponse.json(
        { message: "File is required" },
        { status: 400 },
      );
    }

    if (!displayName) {
      return NextResponse.json(
        { message: "Display name is required" },
        { status: 400 },
      );
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { message: WRONG_TYPE },
        { status: 400 },
      );
    }

    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { message: TOO_LARGE },
        { status: 400 },
      );
    }

    // The type is read from the file's content. What the client stated is not stored.
    const checked = await checkUploadedFile(file, UPLOAD_TAKES.photoOrPdf);
    if (!checked.ok) {
      return NextResponse.json({ message: WRONG_TYPE }, { status: 400 });
    }

    const sanitizedMissionId = missionId.replace(/[^a-zA-Z0-9-]/g, "");
    const basePath = `missions/${sanitizedMissionId}`;

    const result = await storageService.upload({
      file,
      fileName: file.name,
      contentType: checked.contentType,
      basePath,
      metadata: {
        missionId,
        uploadedBy: session.userId,
        displayName,
      },
    });

    const [attachment] = await db
      .insert(missionAttachments)
      .values({
        missionId,
        uploadedBy: session.userId,
        filePath: result.filePath,
        fileName: result.fileName,
        displayName,
        fileSize: result.fileSize,
        contentType: result.contentType,
        uploadType: "admin_document",
      })
      .returning();

    return NextResponse.json({ attachment }, { status: 201 });
  } catch (error) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error("Error uploading mission attachment:", error);
    return NextResponse.json(
      { message: "Failed to upload attachment" },
      { status: 500 },
    );
  }
}
