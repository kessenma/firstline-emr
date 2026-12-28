// apps/web/app/api/admin/GET/storage-encryption/route.ts
// Admin: stored-file encryption as Server Setup shows it: the key fingerprints (never a
// key) and the background job's progress (lib/storage/encryption/status.ts).
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { loadEncryptionStatus } from "@/lib/storage/encryption/status";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session?.isAdmin) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  return NextResponse.json(await loadEncryptionStatus(), { headers: { "Cache-Control": "no-store" } });
}
