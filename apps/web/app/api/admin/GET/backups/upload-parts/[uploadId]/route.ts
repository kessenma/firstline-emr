// apps/web/app/api/admin/GET/backups/upload-parts/[uploadId]/route.ts
// Where an upload in parts stands: parts received, checking, done or failed.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { getPartUploads } from "@/lib/backup/parts/server";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ uploadId: string }> },
) {
  try {
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;
    const { uploadId } = await params;
    const result = await getPartUploads().status(session, uploadId);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("Backup upload status error:", error);
    return NextResponse.json({ message: "Failed to read the upload status" }, { status: 500 });
  }
}
