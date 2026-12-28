// app/api/my-cases/cases/[caseId]/assignments/route.ts
// POST put me on a case (or ask to be), or put someone else on it (D3, D8)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { validateAssignInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { assign } from "@/lib/my-cases/cases";
import { assignmentRow } from "@/lib/my-cases/list";
import { readId } from "@/lib/my-cases/query";

type Params = { params: Promise<{ caseId: string }> };

export async function POST(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "assignments POST", async (session) => {
    const caseId = readId((await props.params).caseId);
    const v = validateAssignInput(await readJson(request));
    if (!v.ok) throw invalid(v.details);
    const out = await assign(caseId, v.value, session);
    return ok({ assignment: assignmentRow(out.row) }, out.created ? 201 : 200);
  });
}
