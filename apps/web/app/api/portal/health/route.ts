// apps/web/app/api/portal/health/route.ts
//
// GET: My health for the signed-in patient (contract → Patient portal API, Phase 7):
// {allergies, medications, problems: PortalListItem[]}, active rows only, items the patient
// added marked `fromPatient`. Only that patient's rows. 401 without a live session.
// Phase 9 adds the writes under ./items.

import { NextResponse, type NextRequest } from "next/server";
import { errorSummary } from "@/lib/errorSummary";
import { portalHealth } from "@/lib/portal/documents";
import { requirePortalSession } from "@/lib/portal/session/read";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    return NextResponse.json(await portalHealth(auth.session), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[portal health] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not read My health" }, { status: 500 });
  }
}
