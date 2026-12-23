// apps/web/app/api/portal/sign-in/pairing/[id]/route.ts
//
// GET: the waiting browser polls its pairing every 2 s with the secret cookie
// (README → Flows → "Sign-in B"). {status: "waiting" | "denied" | "expired" | "gone"}, or
// {status: "signed_in"} with the session cookie, exactly once and only to the browser holding
// the secret; 404 not_found when the patient may no longer use the portal.
//
// Sign-in route: no session yet, so it doesn't call requirePortalSession
// (portalCallerChecks.test.ts lists it as an exception).

import { NextResponse, type NextRequest } from "next/server";
import type { PairingPollAnswer, PortalErrorBody } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { clearPairingCookie, readPairingSecret, setSessionCookie } from "@/lib/portal/session/cookie";
import { pollPairing } from "@/lib/portal/session/pairing";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const result = await pollPairing(id, readPairingSecret(request));
    if (result.status === "not_found") {
      const response = NextResponse.json<PortalErrorBody>({ code: "not_found" }, { status: 404, headers: NO_STORE });
      clearPairingCookie(response);
      return response;
    }
    if (result.status === "signed_in") {
      const response = NextResponse.json<PairingPollAnswer>({ status: "signed_in" }, { headers: NO_STORE });
      setSessionCookie(response, result.session.token, result.session.maxHours * 3600);
      clearPairingCookie(response);
      return response;
    }
    return NextResponse.json<PairingPollAnswer>({ status: result.status }, { headers: NO_STORE });
  } catch (error) {
    console.error("[portal pairing poll] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not check" }, { status: 500, headers: NO_STORE });
  }
}
