// apps/web/app/api/portal/documents/route.ts
//
// GET: the signed-in patient's Documents (contract → Patient portal API, Phase 7):
// {prescriptions, visits, intake}. Only that patient's rows (lib/portal/documents.ts). 401
// {code: "signed_out", reason?} without a live session.

import { NextResponse, type NextRequest } from "next/server";
import { errorSummary } from "@/lib/errorSummary";
import { portalDocuments } from "@/lib/portal/documents";
import { requirePortalSession } from "@/lib/portal/session/read";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    return NextResponse.json(await portalDocuments(auth.session.patientId), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[portal documents] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not read the documents" }, { status: 500 });
  }
}
