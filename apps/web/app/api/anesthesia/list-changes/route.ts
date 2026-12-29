// app/api/anesthesia/list-changes/route.ts
// GET [?list=drug_list|case_templates]  the History of the organization's drug list and case
//     templates, newest first (at most 200 lines), and what the caller may change.
//
// Who: an admin always; a person who leads a mission's anesthesia today only while the
// organization's switch is on. The rule is the one the two lists' POST routes ask, so `about`
// and a save cannot disagree. Anyone else is answered as if the route held nothing (404). With
// the beta feature off it answers as the record's other routes do (403).
//
// A read: it stores nothing and sends nothing. The lines are the organization's, not a
// patient's, so no chart is opened by reading them.
// Shapes: packages/shared/src/anesthesia/listHistory.ts.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { isLeadEditableList, type ListChangesResponse } from "@firstline/shared/anesthesia";
import { NOT_FOUND, anesthesiaErrorResponse, badRequest, featureGate } from "@/lib/anesthesia/http";
import { listChangesFor } from "@/lib/anesthesia/listHistory";

export async function GET(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const asked = request.nextUrl.searchParams.get("list");
    const list = asked !== null && isLeadEditableList(asked) ? asked : null;
    // Who may read is asked first: a caller who may not gets the same answer whatever they sent.
    const answer = await listChangesFor(gate.session, list);
    if (!answer) return NOT_FOUND();
    if (asked !== null && list === null) return badRequest(["list is drug_list or case_templates."]);
    return NextResponse.json(answer satisfies ListChangesResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "list-changes GET");
  }
}
