// app/api/my-cases/drafts/discard/route.ts
// POST throw away one day's draft

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { isValidDay, missionIdOf } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { discardDraft } from "@/lib/my-cases/drafts";
import { readMissionId } from "@/lib/my-cases/query";

export async function POST(request: NextRequest) {
  return withMyCasesSession(request, "drafts discard", async (session) => {
    const body = ((await readJson(request)) ?? {}) as Record<string, unknown>;
    if (!isValidDay(body.day)) throw invalid(["day must be a day (YYYY-MM-DD)"]);
    const missionId = readMissionId(missionIdOf(body.missionId));
    return ok(await discardDraft(missionId, body.day, session));
  });
}
