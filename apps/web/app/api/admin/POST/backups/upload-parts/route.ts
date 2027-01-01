// apps/web/app/api/admin/POST/backups/upload-parts/route.ts
// Start uploading a backup in parts (lib/backup/parts/session.ts).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { getPartUploads } from "@/lib/backup/parts/server";
import { demoBlockedResponse } from "@/lib/demo/http";

export async function POST(request: Request) {
  try {
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;
    const input = await request.json().catch(() => null);
    const result = await getPartUploads().start(session, input);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error("Backup upload start error:", error);
    return NextResponse.json({ message: "Failed to start the upload" }, { status: 500 });
  }
}
