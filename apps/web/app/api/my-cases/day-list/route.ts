// app/api/my-cases/day-list/route.ts
// GET the day's list for the wall or the chat: rows and the same text (D12)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { withMyCasesSession, invalid, ok } from "@/lib/my-cases/http";
import { dayList } from "@/lib/my-cases/list";
import { loadReadableScope } from "@/lib/my-cases/scope";
import { readDay, readMissionId } from "@/lib/my-cases/query";
import { db } from "@/db";

export async function GET(request: NextRequest) {
  return withMyCasesSession(request, "day-list", async (session) => {
    const q = request.nextUrl.searchParams;
    const day = readDay(q.get("day"), "day");
    if (!day) throw invalid(["day must be a day (YYYY-MM-DD)"]);
    const scope = await loadReadableScope(db, readMissionId(q.get("missionId")), session);
    return ok(await dayList(db, scope, day, session));
  });
}
