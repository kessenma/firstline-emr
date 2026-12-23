// apps/web/app/api/portal/presence/route.ts
//
// POST {visible: boolean} → 204 (contract → Patient portal API, Phase 5). The page sends
// `visible: true` every 30 seconds while it is on screen and `false` once when it is hidden.
// Visible stamps this sign-in's `last_visible_at`; the doorbell waits while the patient was
// looking within the last two minutes (D9, Phase 6). Hidden changes nothing: the last stamp
// already says when the patient last looked.

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { requirePortalSession } from "@/lib/portal/session/read";
import { jsonObject, refuseForeignOrigin } from "@/lib/portal/session/requestChecks";
import { markVisible } from "@/lib/portal/messages/store";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const visible = (await jsonObject(request))?.visible;
    if (typeof visible !== "boolean") {
      return NextResponse.json<PortalErrorBody>({ code: "bad_request" }, { status: 400 });
    }
    if (visible) await markVisible(auth.session.sessionId);
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[portal presence] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not save presence" }, { status: 500 });
  }
}
