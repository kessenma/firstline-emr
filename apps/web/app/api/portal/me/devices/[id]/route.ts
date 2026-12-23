// apps/web/app/api/portal/me/devices/[id]/route.ts
//
// DELETE → 204: signs out one other device of the signed-in patient (Me → Devices signed in,
// phases/5-portal-chat.md). The device id is a session id from GET /api/portal/me; another
// patient's id, an ended one or a made-up one → 404. This device signs out through
// /api/portal/sign-out (which also clears the cookie). Not in the contract's table yet: the
// report asks the lead to add the row and a PORTAL_ROUTES builder.

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { signOutDevice } from "@/lib/portal/me";
import { requirePortalSession } from "@/lib/portal/session/read";
import { refuseForeignOrigin } from "@/lib/portal/session/requestChecks";

export const dynamic = "force-dynamic";

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const { id } = await context.params;
    if (id === auth.session.sessionId || !(await signOutDevice(auth.session, id))) {
      return NextResponse.json<PortalErrorBody>({ code: "not_found" }, { status: 404 });
    }
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[portal device sign-out] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not sign out that device" }, { status: 500 });
  }
}
