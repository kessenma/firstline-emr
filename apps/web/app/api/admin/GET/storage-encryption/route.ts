// apps/web/app/api/admin/GET/storage-encryption/route.ts
// Admin: stored-file encryption as Server Setup shows it: the key fingerprints (never a
// key) and the background job's progress (lib/storage/encryption/status.ts).
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { loadEncryptionStatus } from "@/lib/storage/encryption/status";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  return NextResponse.json(await loadEncryptionStatus(), { headers: { "Cache-Control": "no-store" } });
}
