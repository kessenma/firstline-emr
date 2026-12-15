// apps/web/app/api/admin/POST/backups/upload-parts/[uploadId]/cancel/route.ts
// Stop an upload and remove the parts sent so far.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { getPartUploads } from "@/lib/backup/parts/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ uploadId: string }> },
) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session || !session.isAdmin) {
      return NextResponse.json({ message: "Unauthorized access" }, { status: 403 });
    }
    const { uploadId } = await params;
    const result = await getPartUploads().cancel(session, uploadId);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("Backup upload cancel error:", error);
    return NextResponse.json({ message: "Failed to cancel the upload" }, { status: 500 });
  }
}
