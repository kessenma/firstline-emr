// apps/web/app/api/portal/read/route.ts
//
// POST {through: iso} → 204 (contract → Patient portal API, Phase 5). The page sends it when the
// newest care-team message is on screen while the page is visible; the read marker
// (`portal_patient_state.read_through`) only moves forward and never past now. The doorbell
// skips a notice for messages already read (D9, Phase 6).

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { requirePortalSession } from "@/lib/portal/session/read";
import { jsonObject, refuseForeignOrigin } from "@/lib/portal/session/requestChecks";
import { parseIsoDate } from "@/lib/portal/messages/shape";
import { markRead } from "@/lib/portal/messages/store";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const through = parseIsoDate((await jsonObject(request))?.through);
    if (!through) return NextResponse.json<PortalErrorBody>({ code: "bad_request" }, { status: 400 });
    await markRead(auth.session.patientId, through);
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[portal read] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not save the read marker" }, { status: 500 });
  }
}
