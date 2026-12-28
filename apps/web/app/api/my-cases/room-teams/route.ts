// app/api/my-cases/room-teams/route.ts
// GET a mission's published room teams for a day range (any approved account)
// PUT set or clear roles of one room's team for a day (live; draft mode answers use_draft)
//     (round 2, Q37). Shapes: packages/shared/src/my-cases/api.ts, docs/features/my-cases/contract.md

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { missionIdOf, validateRoomTeamInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { getRoomTeams, putRoomTeam } from "@/lib/my-cases/roomTeams";
import { readDay, readMissionId } from "@/lib/my-cases/query";

export async function GET(request: NextRequest) {
  return withMyCasesSession(request, "room teams GET", async (session) => {
    const q = request.nextUrl.searchParams;
    const missionId = readMissionId(q.get("missionId"));
    return ok(await getRoomTeams(missionId, readDay(q.get("from"), "from"), readDay(q.get("to"), "to"), session));
  });
}

export async function PUT(request: NextRequest) {
  return withMyCasesSession(request, "room teams PUT", async (session) => {
    const v = validateRoomTeamInput(await readJson(request));
    if (!v.ok) throw invalid(v.details);
    return ok(await putRoomTeam({ ...v.value, missionId: missionIdOf(v.value.missionId) }, session));
  });
}
