// app/api/my-cases/patients/[patientId]/clearing-plan/route.ts
// PATCH the operation and minutes planned when the patient was cleared (round 2, Q41), with the
//       chart rule. Shapes: packages/shared/src/my-cases/api.ts, docs/features/my-cases/contract.md

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { validateClearingPlanInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { setClearingPlan } from "@/lib/my-cases/patientStart";
import { readId } from "@/lib/my-cases/query";
import { denyUnlessChartAccess } from "@/lib/patient/chartAccessDb";

type Params = { params: Promise<{ patientId: string }> };

export async function PATCH(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "clearing plan", async (session) => {
    const patientId = readId((await props.params).patientId);
    const denied = await denyUnlessChartAccess(session, patientId, request);
    if (denied) return denied;
    const v = validateClearingPlanInput(await readJson(request));
    if (!v.ok) throw invalid(v.details);
    return ok(await setClearingPlan(patientId, v.value, session));
  });
}
