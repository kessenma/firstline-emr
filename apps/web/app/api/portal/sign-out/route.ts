// apps/web/app/api/portal/sign-out/route.ts
//
// POST {everywhere?: boolean}: ends this sign-in (`signed_out`), or every sign-in of the patient
// (`signed_out_everywhere`). 204 and the cookie cleared. Without a live session: the 401 every
// portal route gives, with the cookie cleared too. 403 for a write from another origin.

import { NextResponse, type NextRequest } from "next/server";
import { errorSummary } from "@/lib/errorSummary";
import { clearSessionCookie } from "@/lib/portal/session/cookie";
import { requirePortalSession } from "@/lib/portal/session/read";
import { jsonObject, refuseForeignOrigin } from "@/lib/portal/session/requestChecks";
import { endPatientSessions, endSession } from "@/lib/portal/session/sessions";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) {
      clearSessionCookie(auth.response);
      return auth.response;
    }
    const body = await jsonObject(request);
    if (body?.everywhere === true) {
      await endPatientSessions(auth.session.patientId, "signed_out_everywhere");
    } else {
      await endSession(auth.session.sessionId, "signed_out");
    }
    const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    console.error("[portal sign-out] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not sign out" }, { status: 500 });
  }
}
