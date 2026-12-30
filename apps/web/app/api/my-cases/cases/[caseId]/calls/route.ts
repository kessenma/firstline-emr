// app/api/my-cases/cases/[caseId]/calls/route.ts
// POST ask who can take a place on the case (D16)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { withMyCasesSession, ok, readJson } from "@/lib/my-cases/http";
import { readGap, sendCall } from "@/lib/my-cases/calls";
import { callRow } from "@/lib/my-cases/list";
import { readId } from "@/lib/my-cases/query";

type Params = { params: Promise<{ caseId: string }> };

export async function POST(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "calls POST", async (session) => {
    const caseId = readId((await props.params).caseId);
    const gap = readGap(await readJson(request));
    const out = await sendCall(caseId, gap, session);
    return ok({ call: callRow(out.call), recipients: out.recipients }, 201);
  });
}
