// app/api/admin/GET/phone-builds/route.ts
//
// Admins: which app build each phone runs (web admin, "Phone Builds"; PRG10). One row per open
// phone sign-in of an approved account, with its last request, the minimum build per platform
// (server settings PHONE_MIN_BUILD_IOS / PHONE_MIN_BUILD_ANDROID) and the counts below it and
// unknown (builds from before the phone stated its build). Read-only.

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { isDemo } from "@/lib/demo/config";
import { readPhoneBuilds } from "@/lib/sessions/phoneBuilds";
import { errorSummary } from "@/lib/errorSummary";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!session.isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    // A demo shows each visitor the seeded staff's phones and their own, not other visitors'.
    const report = await readPhoneBuilds({
      viewerId: session.userId,
      hideOtherVisitors: await isDemo(),
    });
    return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[phone-builds] could not read phone builds:", errorSummary(error));
    return NextResponse.json({ error: "Could not read phone builds" }, { status: 500 });
  }
}
