// app/api/admin/portal/settings/route.ts
//
// The organization's patient portal settings (docs/features/patient-portal/contract.md → Staff
// side): GET answers PortalOrgSettings; PUT changes the fields it is sent (default mode for
// patients without a mission, default session lengths) and answers the saved settings. A default
// mode that takes patients out of the portal ends their portal sign-ins in the same request.
// Admins only.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { parseOrgSettingsInput, readOrgSettings, saveOrgSettings } from "@/lib/portal/settings";
import { errorSummary } from "@/lib/errorSummary";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  try {
    return NextResponse.json(await readOrgSettings(), { headers: noStore });
  } catch (error) {
    console.error("[admin][portal][settings][GET]", errorSummary(error));
    return NextResponse.json({ message: "Could not read the portal settings." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const parsed = parseOrgSettingsInput(await request.json().catch(() => null));
  if (!parsed.ok) {
    return NextResponse.json({ message: "Check the highlighted fields.", errors: parsed.errors }, { status: 400 });
  }
  try {
    const { settings, outcome } = await saveOrgSettings(parsed.patch, session.userId);
    return NextResponse.json(
      { ...settings, endedSessions: outcome.endedSessions, modeChangedNotices: outcome.modeChangedNotices },
      { headers: noStore },
    );
  } catch (error) {
    console.error("[admin][portal][settings][PUT]", errorSummary(error));
    return NextResponse.json({ message: "Could not save the portal settings." }, { status: 500 });
  }
}
