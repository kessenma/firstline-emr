// app/api/admin/GET/phone-builds/route.ts
//
// Admins: which app build each phone runs (web admin, "Phone Builds"; PRG10). One row per open
// phone sign-in of an approved account, with its last request, the minimum build per platform
// (server settings PHONE_MIN_BUILD_IOS / PHONE_MIN_BUILD_ANDROID) and the counts below it and
// unknown (builds from before the phone stated its build). Read-only.

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { isDemo } from "@/lib/demo/config";
import { readPhoneBuilds } from "@/lib/sessions/phoneBuilds";
import { errorSummary } from "@/lib/errorSummary";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;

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
