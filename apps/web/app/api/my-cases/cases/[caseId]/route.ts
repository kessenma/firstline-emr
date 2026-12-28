// app/api/my-cases/cases/[caseId]/route.ts
// PATCH move or change a planned case: day, room, order, minutes, standby, operation, hospital

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { validatePlanPatch } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { patchCase } from "@/lib/my-cases/cases";
import { readId } from "@/lib/my-cases/query";

type Params = { params: Promise<{ caseId: string }> };

export async function PATCH(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "case PATCH", async (session) => {
    const caseId = readId((await props.params).caseId);
    const v = validatePlanPatch(await readJson(request));
    if (!v.ok) throw invalid(v.details);
    return ok({ case: await patchCase(caseId, v.value, session) });
  });
}
