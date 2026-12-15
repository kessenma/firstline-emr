// apps/web/app/api/admin/POST/backups/upload-parts/[uploadId]/parts/[partNumber]/route.ts
// One part of a backup upload: the raw bytes, with X-Part-Sha256.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { getPartUploads } from "@/lib/backup/parts/server";
import { demoBlockedResponse } from "@/lib/demo/http";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ uploadId: string; partNumber: string }> },
) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session || !session.isAdmin) {
      return NextResponse.json({ message: "Unauthorized access" }, { status: 403 });
    }
    const { uploadId, partNumber } = await params;
    const result = await getPartUploads().putPart(session, uploadId, partNumber, request);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error("Backup upload part error:", error);
    return NextResponse.json({ message: "Failed to store this part. Send it again." }, { status: 500 });
  }
}
