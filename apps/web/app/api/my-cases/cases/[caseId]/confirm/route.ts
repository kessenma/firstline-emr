// app/api/my-cases/cases/[caseId]/confirm/route.ts
// POST confirm a case (D17); confirming twice changes nothing

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { withMyCasesSession, ok } from "@/lib/my-cases/http";
import { confirmCase } from "@/lib/my-cases/cases";
import { readId } from "@/lib/my-cases/query";

type Params = { params: Promise<{ caseId: string }> };

export async function POST(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "case confirm", async (session) => {
    const caseId = readId((await props.params).caseId);
    return ok({ case: await confirmCase(caseId, session) });
  });
}
