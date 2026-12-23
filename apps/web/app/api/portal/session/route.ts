// apps/web/app/api/portal/session/route.ts
//
// GET: the signed-in patient's PortalSessionInfo (contract → Patient portal API). 401
// {code: "signed_out", reason?} without a live session.

import { NextResponse, type NextRequest } from "next/server";
import { errorSummary } from "@/lib/errorSummary";
import { portalSessionInfo } from "@/lib/portal/session/info";
import { requirePortalSession } from "@/lib/portal/session/read";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    return NextResponse.json(await portalSessionInfo(auth.session), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[portal session] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not read the session" }, { status: 500 });
  }
}
