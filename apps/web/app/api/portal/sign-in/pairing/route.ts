// apps/web/app/api/portal/sign-in/pairing/route.ts
//
// POST {}: start signing in on another device (README → Flows → "Sign-in B"). Answers
// {pairingId, code, expiresAt, botLink} and sets the pairing secret cookie (fl_portal_pair,
// Path=/api/portal/sign-in, 5 minutes) that only this browser holds. `botLink` opens the bot
// with the code (t.me/<bot>?start=pp_<code>); it is "" when NEXT_PUBLIC_TELEGRAM_BOT_NAME is
// not set, and the page then shows no QR. 429 too_many after PORTAL_TIMINGS.pairingStartsPerIp
// starts from one address in the window; 403 for a write from another origin.
//
// Sign-in route: no session yet, so it doesn't call requirePortalSession
// (portalCallerChecks.test.ts lists it as an exception).

import { NextResponse, type NextRequest } from "next/server";
import {
  PAIRING_START_PREFIX,
  type PairingStartAnswer,
  type PortalErrorBody,
} from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { setPairingCookie } from "@/lib/portal/session/cookie";
import { startPairing } from "@/lib/portal/session/pairing";
import { callerAddress, deviceLabelOf, refuseForeignOrigin } from "@/lib/portal/session/requestChecks";
import { allowPairingStart } from "@/lib/portal/session/startLimit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** t.me/<bot>?start=pp_<code>, or "" without a bot name. */
function botLinkFor(code: string): string {
  const bot = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_NAME ?? "").trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9_]{3,64}$/.test(bot)) return "";
  return `https://t.me/${bot}?start=${PAIRING_START_PREFIX}${code}`;
}

export async function POST(request: NextRequest) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  if (!allowPairingStart(callerAddress(request.headers))) {
    return NextResponse.json<PortalErrorBody>({ code: "too_many" }, { status: 429, headers: NO_STORE });
  }
  try {
    const pairing = await startPairing(deviceLabelOf(request.headers));
    const body: PairingStartAnswer = {
      pairingId: pairing.pairingId,
      code: pairing.code,
      expiresAt: pairing.expiresAt.toISOString(),
      botLink: botLinkFor(pairing.code),
    };
    const response = NextResponse.json(body, { headers: NO_STORE });
    setPairingCookie(response, pairing.browserSecret);
    return response;
  } catch (error) {
    console.error("[portal pairing start] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not start" }, { status: 500, headers: NO_STORE });
  }
}
