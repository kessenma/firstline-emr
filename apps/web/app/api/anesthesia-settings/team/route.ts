// app/api/anesthesia-settings/team/route.ts
// GET ?missionId=   the team block of a mission's Anesthesia settings page: its current members
//                   (name, picture, specialties, markers on this mission, one line for their
//                   level) and the names on its list of local staff. `org` or no missionId: the
//                   organization's own list, which has no team.
//
// For the mission's current members and admins. Anyone else gets the answer of a mission that
// does not exist. With the Beta feature off: 403, as the page itself is not there.
// It only reads. A level is words on a line: this route gives no right and reads none from it
// (lib/anesthesia-settings/team.ts).

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import type { MissionTeamResponse } from "@firstline/shared/anesthesia";
import { NOT_FOUND, anesthesiaErrorResponse, featureGate } from "@/lib/anesthesia/http";
import { missionOfAddress } from "@/lib/anesthesia-settings/open";
import { readMissionTeam } from "@/lib/anesthesia-settings/team";

export async function GET(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const missionId = missionOfAddress(request.nextUrl.searchParams.get("missionId"));
    if (missionId === undefined) return NOT_FOUND();
    const team = await readMissionTeam(missionId, gate.session);
    if (!team) return NOT_FOUND();
    return NextResponse.json(team satisfies MissionTeamResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "anesthesia-settings team GET");
  }
}
