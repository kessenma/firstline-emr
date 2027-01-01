// app/api/my-cases/chat-post/route.ts
// POST send the day's list to the mission's group chat (planners, admins; D12)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { isValidDay, missionIdOf } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { chatPost } from "@/lib/my-cases/chat";
import { readMissionId } from "@/lib/my-cases/query";

export async function POST(request: NextRequest) {
  return withMyCasesSession(request, "chat-post", async (session) => {
    const body = ((await readJson(request)) ?? {}) as Record<string, unknown>;
    if (!isValidDay(body.day)) throw invalid(["day must be a day (YYYY-MM-DD)"]);
    return ok(await chatPost(readMissionId(missionIdOf(body.missionId)), body.day, session));
  });
}
