// app/api/admin/data-exchange/connection/send/route.ts
// POST SendRequest → a `send` job (201 { job }), stepped with /jobs/{id}/step. createSendJob
// writes the "send started" log row (D19). Admin only.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { SendJobResponse } from "@/lib/fhir/remote/api";
import { errorJson } from "../_lib/guard";
import { guard, startSend } from "../_lib/service";

export async function POST(request: Request) {
  return guard(request, "send", async (actor) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorJson(400, "Send JSON { selection, overwrite? }");
    }
    const job = await startSend(actor, body);
    return NextResponse.json({ job } satisfies SendJobResponse, { status: 201 });
  });
}
