// app/api/admin/data-exchange/connection/readiness/route.ts
// POST SendSelection ({ patientIds } or { missionId }) → ReadinessResponse: per patient "ready" or
// the reasons in plain words, and the server name for the confirm step. Admin only; logged (D19).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { errorJson } from "../_lib/guard";
import { guard, readiness } from "../_lib/service";

export async function POST(request: Request) {
  return guard(request, "send_readiness", async (actor) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorJson(400, "Send JSON { patientIds } or { missionId }");
    }
    return NextResponse.json(await readiness(actor, body));
  });
}
