// app/api/my-cases/cases/route.ts
// GET  a mission's case list for a day range, or the account's own cases (mine=1)
// POST plan a case (the planning rule decides who may, and whether it goes live)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { validatePlanCaseInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { listCases, planCase } from "@/lib/my-cases/cases";
import { readDay, readMissionId } from "@/lib/my-cases/query";

export async function GET(request: NextRequest) {
  return withMyCasesSession(request, "cases GET", async (session) => {
    const q = request.nextUrl.searchParams;
    return ok(
      await listCases(
        {
          missionId: readMissionId(q.get("missionId")),
          from: readDay(q.get("from"), "from"),
          to: readDay(q.get("to"), "to"),
          mine: q.get("mine") === "1" || q.get("mine") === "true",
        },
        session,
      ),
    );
  });
}

export async function POST(request: NextRequest) {
  return withMyCasesSession(request, "cases POST", async (session) => {
    const v = validatePlanCaseInput(await readJson(request));
    if (!v.ok) throw invalid(v.details);
    const out = await planCase(v.value, session);
    return ok({ case: out.case }, out.created ? 201 : 200);
  });
}
