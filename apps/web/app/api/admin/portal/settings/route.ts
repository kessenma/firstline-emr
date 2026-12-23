// app/api/admin/portal/settings/route.ts
//
// The organization's patient portal settings (docs/features/patient-portal/contract.md → Staff
// side): GET answers PortalOrgSettings; PUT changes the fields it is sent (default mode for
// patients without a mission, default session lengths) and answers the saved settings. A default
// mode that takes patients out of the portal ends their portal sign-ins in the same request.
// Both also carry `shareNotes`, "Clinicians may share notes with patients" (Phase 14, off until
// an admin turns it on; lib/portal/noteShares.ts). Admins only.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { parseOrgSettingsInput, readOrgSettings, saveOrgSettings } from "@/lib/portal/settings";
import { readNoteSharingSetting, saveNoteSharingSetting } from "@/lib/portal/noteShares";
import { errorSummary } from "@/lib/errorSummary";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  try {
    const [settings, shareNotes] = await Promise.all([readOrgSettings(), readNoteSharingSetting()]);
    return NextResponse.json({ ...settings, shareNotes }, { headers: noStore });
  } catch (error) {
    console.error("[admin][portal][settings][GET]", errorSummary(error));
    return NextResponse.json({ message: "Could not read the portal settings." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const body: unknown = await request.json().catch(() => null);
  const parsed = parseOrgSettingsInput(body);
  const shareNotes =
    body && typeof body === "object" && "shareNotes" in body ? (body as { shareNotes: unknown }).shareNotes : undefined;
  const badSwitch = shareNotes !== undefined && typeof shareNotes !== "boolean";
  if (!parsed.ok || badSwitch) {
    const errors = { ...(parsed.ok ? {} : parsed.errors), ...(badSwitch ? { shareNotes: "Must be true or false." } : {}) };
    return NextResponse.json({ message: "Check the highlighted fields.", errors }, { status: 400 });
  }
  try {
    const savedShareNotes =
      typeof shareNotes === "boolean"
        ? await saveNoteSharingSetting(shareNotes, session.userId)
        : await readNoteSharingSetting();
    // Only the switch sent: leave the other settings alone.
    if (typeof shareNotes === "boolean" && Object.keys(parsed.patch).length === 0) {
      return NextResponse.json(
        { ...(await readOrgSettings()), shareNotes: savedShareNotes, endedSessions: 0, modeChangedNotices: 0 },
        { headers: noStore },
      );
    }
    const { settings, outcome } = await saveOrgSettings(parsed.patch, session.userId);
    return NextResponse.json(
      {
        ...settings,
        shareNotes: savedShareNotes,
        endedSessions: outcome.endedSessions,
        modeChangedNotices: outcome.modeChangedNotices,
      },
      { headers: noStore },
    );
  } catch (error) {
    console.error("[admin][portal][settings][PUT]", errorSummary(error));
    return NextResponse.json({ message: "Could not save the portal settings." }, { status: 500 });
  }
}
