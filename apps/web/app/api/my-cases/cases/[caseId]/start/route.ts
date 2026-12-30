// app/api/my-cases/cases/[caseId]/start/route.ts
// POST start a case: planned to running, the plan's people onto the record, the patient to
//      Peri-Op / In Surgery (D7)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { validateStartInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { startCase } from "@/lib/my-cases/cases";
import { readId } from "@/lib/my-cases/query";

type Params = { params: Promise<{ caseId: string }> };

export async function POST(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "case start", async (session) => {
    const caseId = readId((await props.params).caseId);
    const v = validateStartInput(await readJson(request));
    if (!v.ok) throw invalid(v.details);
    return ok(await startCase(caseId, v.value, session));
  });
}
