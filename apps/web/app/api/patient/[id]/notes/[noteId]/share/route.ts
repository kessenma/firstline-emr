// app/api/patient/[id]/notes/[noteId]/share/route.ts
//
// Sharing one note with the patient's portal (patient portal Phase 14, lib/portal/noteShares.ts):
//   POST    share the note's current version (again: the patient then reads the new one).
//           Tells the note's author when it is someone else's note. 200 {share, authorNotified}.
//   DELETE  stop sharing. Tells nobody. 200 {share: null}.
// Refusals: 404 for a note that isn't this patient's (or a chart the caller can't open); 409
// {code, error} for sharing switched off, a patient not on the portal, a draft, a call
// transcript, or (DELETE) a note that isn't shared. A refused request records nothing.
// Staff session or Bearer (source web or phone in the chart access record).

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { isValidUuid } from "@/lib/validation";
import { denyUnlessChartAccess } from "@/lib/patient/chartAccessDb";
import { requestSource } from "@/lib/patient/chartAccessRecord";
import { shareActor, shareNote, unshareNote, type ShareOutcome } from "@/lib/portal/noteShares";
import { SHARE_REFUSAL_TEXT } from "@/lib/portal/noteSharingRules";
import { errorSummary } from "@/lib/errorSummary";

type Params = { params: Promise<{ id: string; noteId: string }> };

const noStore = { "Cache-Control": "no-store" };

function answer(outcome: ShareOutcome): NextResponse {
  if (outcome.ok) {
    return NextResponse.json({ share: outcome.share, authorNotified: outcome.authorNotified }, { headers: noStore });
  }
  if (outcome.status === 404) return NextResponse.json({ error: "Note not found" }, { status: 404, headers: noStore });
  return NextResponse.json(
    { code: outcome.code, error: SHARE_REFUSAL_TEXT[outcome.code] },
    { status: 409, headers: noStore },
  );
}

async function handle(request: NextRequest, props: Params, kind: "share" | "unshare") {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id, noteId } = await props.params;
  if (!isValidUuid(id) || !isValidUuid(noteId)) {
    return NextResponse.json({ error: "Invalid ID format" }, { status: 400 });
  }
  const denied = await denyUnlessChartAccess(session, id);
  if (denied) return denied;
  try {
    const actor = await shareActor(session.userId, id);
    const input = { patientId: id, noteId, actor, source: requestSource(request) };
    return answer(kind === "share" ? await shareNote(input) : await unshareNote(input));
  } catch (error) {
    console.error(`[patient][note-share][${kind}]`, errorSummary(error));
    return NextResponse.json({ error: "Could not change sharing for this note." }, { status: 500 });
  }
}

export async function POST(request: NextRequest, props: Params) {
  return handle(request, props, "share");
}

export async function DELETE(request: NextRequest, props: Params) {
  return handle(request, props, "unshare");
}
