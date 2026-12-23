// apps/web/app/api/portal/channel/route.ts
//
// POST {channel: "portal" | "telegram"} → {channel} (contract → Patient portal API, Phase 5).
// Patient chooses missions only (any other patient → 404 not_found). Picking Telegram ends every
// portal sign-in of the patient, this one included, so the page goes to the signed-out page
// next (lib/portal/choice.ts).

import { NextResponse, type NextRequest } from "next/server";
import type { ChannelChoice, PortalErrorBody } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { saveChannelChoice } from "@/lib/portal/choice";
import { requirePortalSession } from "@/lib/portal/session/read";
import { jsonObject, refuseForeignOrigin } from "@/lib/portal/session/requestChecks";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const channel = (await jsonObject(request))?.channel;
    if (channel !== "portal" && channel !== "telegram") {
      return NextResponse.json<PortalErrorBody>({ code: "bad_request" }, { status: 400 });
    }
    const result = await saveChannelChoice(auth.session.patientId, channel, "portal");
    if (!result.saved) return NextResponse.json<PortalErrorBody>({ code: "not_found" }, { status: 404 });
    return NextResponse.json<{ channel: ChannelChoice }>({ channel }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[portal channel] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not save the choice" }, { status: 500 });
  }
}
