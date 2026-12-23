// app/api/admin/portal/missions/[missionId]/route.ts
//
// One mission's patient portal settings (docs/features/patient-portal/contract.md → Staff side):
// GET answers PortalMissionSettings plus the mission's `country` and `linkedPatients` (patients
// with a Telegram chat) for the admin card; PUT changes the fields it is sent (mode, session
// lengths, null = the organization's) and answers the saved settings. A mode that takes patients
// out of the portal ends their portal sign-ins in the same request. Admins only.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { isValidUuid } from "@/lib/validation";
import {
  parseMissionSettingsInput,
  readMissionSettings,
  saveMissionSettings,
} from "@/lib/portal/settings";
import { errorSummary } from "@/lib/errorSummary";

const noStore = { "Cache-Control": "no-store" };
const notFound = () => NextResponse.json({ message: "Mission not found" }, { status: 404 });

export async function GET(request: NextRequest, props: { params: Promise<{ missionId: string }> }) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const { missionId } = await props.params;
  if (!isValidUuid(missionId)) return notFound();
  try {
    const settings = await readMissionSettings(missionId);
    return settings ? NextResponse.json(settings, { headers: noStore }) : notFound();
  } catch (error) {
    console.error("[admin][portal][mission][GET]", errorSummary(error));
    return NextResponse.json({ message: "Could not read the mission's portal settings." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, props: { params: Promise<{ missionId: string }> }) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const { missionId } = await props.params;
  if (!isValidUuid(missionId)) return notFound();
  const parsed = parseMissionSettingsInput(await request.json().catch(() => null));
  if (!parsed.ok) {
    return NextResponse.json({ message: "Check the highlighted fields.", errors: parsed.errors }, { status: 400 });
  }
  try {
    const saved = await saveMissionSettings(missionId, parsed.patch, session.userId);
    if (!saved) return notFound();
    return NextResponse.json(
      {
        ...saved.settings,
        endedSessions: saved.outcome.endedSessions,
        modeChangedNotices: saved.outcome.modeChangedNotices,
      },
      { headers: noStore },
    );
  } catch (error) {
    console.error("[admin][portal][mission][PUT]", errorSummary(error));
    return NextResponse.json({ message: "Could not save the mission's portal settings." }, { status: 500 });
  }
}
