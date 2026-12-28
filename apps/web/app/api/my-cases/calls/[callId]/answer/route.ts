// app/api/my-cases/calls/[callId]/answer/route.ts
// POST answer a call: take the place (Pick your own) or offer to (planner styles)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { withMyCasesSession, ok } from "@/lib/my-cases/http";
import { answerCall } from "@/lib/my-cases/calls";
import { assignmentRow } from "@/lib/my-cases/list";
import { readId } from "@/lib/my-cases/query";

type Params = { params: Promise<{ callId: string }> };

export async function POST(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "call answer", async (session) => {
    const callId = readId((await props.params).callId);
    const out = await answerCall(callId, session);
    return ok({ outcome: out.outcome, assignment: assignmentRow(out.row) });
  });
}
