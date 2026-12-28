// app/api/my-cases/calls/[callId]/answer/route.ts
// POST answer a call: take the place (Pick your own) or offer to (planner styles). Round 2
//      (Q28): `answeredAt` marks an answer queued offline; a place filled meanwhile answers
//      `taken` (200) and tells the person, instead of 409.

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { validateCallAnswerInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok } from "@/lib/my-cases/http";
import { answerCall } from "@/lib/my-cases/calls";
import { assignmentRow } from "@/lib/my-cases/list";
import { readId } from "@/lib/my-cases/query";

type Params = { params: Promise<{ callId: string }> };

/** The body is optional: none, `{}` or `{ answeredAt }`. */
async function readBody(request: NextRequest): Promise<unknown> {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw invalid(["body must be JSON"]);
  }
}

export async function POST(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "call answer", async (session) => {
    const callId = readId((await props.params).callId);
    const v = validateCallAnswerInput(await readBody(request));
    if (!v.ok) throw invalid(v.details);
    const out = await answerCall(callId, session, v.value.answeredAt);
    if (out.outcome === "taken") return ok({ outcome: "taken", assignment: null, takenByName: out.takenByName });
    return ok({ outcome: out.outcome, assignment: assignmentRow(out.row) });
  });
}
