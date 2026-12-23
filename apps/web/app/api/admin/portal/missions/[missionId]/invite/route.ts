// app/api/admin/portal/missions/[missionId]/invite/route.ts
//
// "Invite this mission's patients" (docs/features/patient-portal/README.md → Switching mode):
// POST queues one invite per patient of the mission with a Telegram chat (lib/portal/notices/
// queue.ts → queueMissionInvites) and answers {queued}; the notice timer sends them, at most 20
// per tick, each in the patient's language with the privacy statement and the portal button
// (or, on a "Patient chooses" mission, the choice). 409 when the mission is on Telegram chat.
// GET answers {queued, sent}: the mission card's counts. Admins only.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { isValidUuid } from "@/lib/validation";
import { errorSummary } from "@/lib/errorSummary";
import { missionInviteCounts, queueMissionInvites } from "@/lib/portal/notices/queue";

const noStore = { "Cache-Control": "no-store" };
const notFound = () => NextResponse.json({ message: "Mission not found" }, { status: 404 });

export async function GET(request: NextRequest, props: { params: Promise<{ missionId: string }> }) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const { missionId } = await props.params;
  if (!isValidUuid(missionId)) return notFound();
  try {
    return NextResponse.json(await missionInviteCounts(missionId), { headers: noStore });
  } catch (error) {
    console.error("[admin][portal][invite][GET]", errorSummary(error));
    return NextResponse.json({ message: "Could not read the invites." }, { status: 500 });
  }
}

export async function POST(request: NextRequest, props: { params: Promise<{ missionId: string }> }) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const { missionId } = await props.params;
  if (!isValidUuid(missionId)) return notFound();
  try {
    const queued = await queueMissionInvites(missionId);
    if (queued === null) {
      return NextResponse.json(
        { message: "Switch the mission to Portal or Patient chooses, and save, before inviting its patients." },
        { status: 409 },
      );
    }
    return NextResponse.json({ queued }, { headers: noStore });
  } catch (error) {
    console.error("[admin][portal][invite][POST]", errorSummary(error));
    return NextResponse.json({ message: "Could not queue the invites." }, { status: 500 });
  }
}
