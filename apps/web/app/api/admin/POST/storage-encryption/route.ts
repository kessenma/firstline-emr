// apps/web/app/api/admin/POST/storage-encryption/route.ts
// Admin: pause the stored-file encryption job, let it carry on, or check every file again.
// Body: { action: "pause" | "resume" | "run" }. Answers the new status.
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { parseJobAction, saveJobAction } from "@/lib/storage/encryption/control";
import { loadEncryptionStatus } from "@/lib/storage/encryption/status";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session?.isAdmin) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  const action = parseJobAction(await request.json().catch(() => null));
  if (!action) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  try {
    await saveJobAction(action);
  } catch (error) {
    console.error("[admin][storage-encryption][POST]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not save that: check the storage key and file storage under Checks." }, { status: 503 });
  }
  console.log(`[storage-job] ${action} by admin ${session.userId}`);
  return NextResponse.json(await loadEncryptionStatus(), { headers: { "Cache-Control": "no-store" } });
}
