// apps/web/app/api/portal/sign-in/link/route.ts
//
// POST {token}: the link landing page swaps a one-time link from the bot for a session
// (README → Flows → "Sign-in A"). 200 {ok: true} + the session cookie; 410 link_not_usable
// (wrong, used, revoked or too old); 404 not_found (the patient may no longer use the portal);
// 403 for a write from another origin.
//
// Sign-in route: no session yet, so it doesn't call requirePortalSession
// (portalCallerChecks.test.ts lists it as an exception).

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { setSessionCookie } from "@/lib/portal/session/cookie";
import { signInWithLink } from "@/lib/portal/session/links";
import { deviceLabelOf, jsonObject, refuseForeignOrigin } from "@/lib/portal/session/requestChecks";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  const body = await jsonObject(request);
  try {
    const result = await signInWithLink(body?.token, deviceLabelOf(request.headers));
    if (!result.ok) {
      const status = result.code === "not_found" ? 404 : 410;
      return NextResponse.json<PortalErrorBody>({ code: result.code }, { status, headers: NO_STORE });
    }
    const response = NextResponse.json({ ok: true }, { headers: NO_STORE });
    setSessionCookie(response, result.session.token, result.session.maxHours * 3600);
    return response;
  } catch (error) {
    console.error("[portal sign-in link] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not sign in" }, { status: 500, headers: NO_STORE });
  }
}
