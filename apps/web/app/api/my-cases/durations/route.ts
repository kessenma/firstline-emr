// app/api/my-cases/durations/route.ts
// GET how long cases take: medians of the organization's finished cases per operation, and per
//     operation and surgeon, plus the mission's specialty defaults (round 2, Q38; any approved
//     account). Shapes: packages/shared/src/my-cases/api.ts, docs/features/my-cases/contract.md

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { withMyCasesSession, ok } from "@/lib/my-cases/http";
import { getDurations } from "@/lib/my-cases/durations";
import { readMissionId } from "@/lib/my-cases/query";

export async function GET(request: NextRequest) {
  return withMyCasesSession(request, "durations GET", async (session) => {
    const missionId = readMissionId(request.nextUrl.searchParams.get("missionId"));
    return ok(await getDurations(missionId, session));
  });
}
