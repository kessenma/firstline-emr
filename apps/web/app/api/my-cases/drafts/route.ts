// app/api/my-cases/drafts/route.ts
// GET  a mission's drafts for a day range (planners, the anesthesia lead, admins)
// PUT  save one day's draft; merged field by field with what is stored (D4)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { addDays, MY_CASES_LIMITS, validateSaveDraftInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { getDrafts, saveDraft } from "@/lib/my-cases/drafts";
import { readDay, readMissionId } from "@/lib/my-cases/query";

export async function GET(request: NextRequest) {
  return withMyCasesSession(request, "drafts GET", async (session) => {
    const q = request.nextUrl.searchParams;
    const from = readDay(q.get("from"), "from") ?? new Date().toISOString().slice(0, 10);
    const to = readDay(q.get("to"), "to") ?? addDays(from, MY_CASES_LIMITS.rangeDaysMax - 1);
    if (to < from) throw invalid(["to must not be before from"]);
    return ok(await getDrafts(readMissionId(q.get("missionId")), from, to, session));
  });
}

export async function PUT(request: NextRequest) {
  return withMyCasesSession(request, "drafts PUT", async (session) => {
    const v = validateSaveDraftInput(await readJson(request));
    if (!v.ok) throw invalid(v.details);
    return ok(await saveDraft(v.value, session));
  });
}
