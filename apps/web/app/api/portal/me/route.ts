// apps/web/app/api/portal/me/route.ts
//
// GET → PortalMe (contract → Patient portal API, Phase 5): details (read only until Phase 9),
// devices signed in (this one first), whether Telegram notices reach the patient, and the care
// team who can read the messages (lib/portal/me.ts). 401 without a live session.

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody, PortalMe } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { readPortalMe } from "@/lib/portal/me";
import { requirePortalSession } from "@/lib/portal/session/read";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const me = await readPortalMe(auth.session);
    if (!me) return NextResponse.json<PortalErrorBody>({ code: "not_found" }, { status: 404 });
    return NextResponse.json<PortalMe>(me, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[portal me] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not read your details" }, { status: 500 });
  }
}
