// app/api/my-cases/calls/[callId]/close/route.ts
// POST close an open call (its sender, people on the case, planners, admins)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { withMyCasesSession, ok } from "@/lib/my-cases/http";
import { closeCall } from "@/lib/my-cases/calls";
import { callRow } from "@/lib/my-cases/list";
import { readId } from "@/lib/my-cases/query";

type Params = { params: Promise<{ callId: string }> };

export async function POST(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "call close", async (session) => {
    const callId = readId((await props.params).callId);
    const call = await closeCall(callId, session);
    return ok({ call: callRow(call), recipients: call.recipientCount });
  });
}
