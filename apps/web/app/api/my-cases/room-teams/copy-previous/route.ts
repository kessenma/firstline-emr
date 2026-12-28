// app/api/my-cases/room-teams/copy-previous/route.ts
// POST "Same team as yesterday": copy the nearest earlier day's published room teams to a day
//      (live, or into the day's draft in draft mode) (round 2, Q37).
//      Shapes: packages/shared/src/my-cases/api.ts, docs/features/my-cases/contract.md

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { missionIdOf, validateRoomTeamCopyInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { copyPreviousTeams } from "@/lib/my-cases/roomTeams";

export async function POST(request: NextRequest) {
  return withMyCasesSession(request, "room teams copy", async (session) => {
    const v = validateRoomTeamCopyInput(await readJson(request));
    if (!v.ok) throw invalid(v.details);
    return ok(await copyPreviousTeams({ ...v.value, missionId: missionIdOf(v.value.missionId) }, session));
  });
}
