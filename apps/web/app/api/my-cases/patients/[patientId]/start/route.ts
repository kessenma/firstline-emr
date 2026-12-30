// app/api/my-cases/patients/[patientId]/start/route.ts
// POST "In Surgery": start the patient's planned case of today, or make one and start it when
//      none is planned (round 2, Q26), with the chart rule.
//      Shapes: packages/shared/src/my-cases/api.ts, docs/features/my-cases/contract.md

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { validateStartTodayInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { startToday } from "@/lib/my-cases/patientStart";
import { readId } from "@/lib/my-cases/query";
import { denyUnlessChartAccess } from "@/lib/patient/chartAccessDb";

type Params = { params: Promise<{ patientId: string }> };

export async function POST(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "patient start", async (session) => {
    const patientId = readId((await props.params).patientId);
    const denied = await denyUnlessChartAccess(session, patientId, request);
    if (denied) return denied;
    const body = await readJson(request);
    const v = validateStartTodayInput(body ?? {});
    if (!v.ok) throw invalid(v.details);
    const out = await startToday(patientId, v.value, session);
    return ok(out.body, out.status);
  });
}
