// app/api/my-cases/cases/[caseId]/cancel/route.ts
// POST cancel a planned case, with a reason

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { withMyCasesSession, ok, readJson } from "@/lib/my-cases/http";
import { cancelCase, readReason } from "@/lib/my-cases/cases";
import { readId } from "@/lib/my-cases/query";

type Params = { params: Promise<{ caseId: string }> };

export async function POST(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "case cancel", async (session) => {
    const caseId = readId((await props.params).caseId);
    const reason = readReason(await readJson(request));
    return ok({ case: await cancelCase(caseId, reason, session) });
  });
}
