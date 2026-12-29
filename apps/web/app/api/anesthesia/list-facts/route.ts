// app/api/anesthesia/list-facts/route.ts
// GET ?missionId=&from=&to=[&mine=1]  the theatre list's facts about the running and recovering
//     cases of a case list: time since the charted anesthesia start, who is charting (with their
//     lead label on the case's mission, when they hold one), how many lines the Missing list
//     has, the ASA class when it is IV or higher, the airway tick when it was answered yes, and
//     the last round with its age.
//
// A read: it stores nothing of the record and sends nothing. A case whose facts are answered is
// written to the record of chart access, as any read of the record is. The query is the one
// GET /api/my-cases/cases takes, and the list is that route's own.
//
// Who gets a case's facts: a signed-in, approved account that may open that case's record today
// (the rule of GET /api/anesthesia/cases/{caseId}). Any other case is left out of the answer.
// With the beta feature off the answer holds no case.
// Shapes: packages/shared/src/anesthesia/listLine.ts.

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import type { ListFactsResponse } from "@firstline/shared/anesthesia";
import { caseListFacts } from "@/lib/anesthesia/listFacts";
import { ok, withMyCasesSession } from "@/lib/my-cases/http";
import { readDay, readMissionId } from "@/lib/my-cases/query";

export async function GET(request: NextRequest) {
  return withMyCasesSession(request, "list facts GET", async (session) => {
    const q = request.nextUrl.searchParams;
    const answer = await caseListFacts(
      {
        missionId: readMissionId(q.get("missionId")),
        from: readDay(q.get("from"), "from"),
        to: readDay(q.get("to"), "to"),
        mine: q.get("mine") === "1" || q.get("mine") === "true",
      },
      session,
      request,
    );
    return ok(answer satisfies ListFactsResponse);
  });
}
