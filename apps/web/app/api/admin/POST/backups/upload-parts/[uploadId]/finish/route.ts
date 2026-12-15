// apps/web/app/api/admin/POST/backups/upload-parts/[uploadId]/finish/route.ts
// All parts are in: join them, check the file and list the backup.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { getPartUploads } from "@/lib/backup/parts/server";
import { demoBlockedResponse } from "@/lib/demo/http";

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
    const input = await request.json().catch(() => ({}));
    const result = await getPartUploads().finish(session, uploadId, input);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error("Backup upload finish error:", error);
    return NextResponse.json({ message: "Failed to finish the upload" }, { status: 500 });
  }
}
