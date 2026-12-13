// app/api/admin/data-exchange/connection/test/route.ts
// POST { what: "pull" | "send" } → TestResponse (lib/fhir/remote/api.ts). A failed check answers
// 200 with ok: false, the reason and the OpenEMR setting to turn on. Admin only; logged (D19).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { errorJson } from "../_lib/guard";
import { guard, testConnection } from "../_lib/service";

export async function POST(request: Request) {
  return guard(request, "connection_test", async (actor) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorJson(400, 'Send JSON { what: "pull" | "send" }');
    }
    return NextResponse.json(await testConnection(actor, body));
  });
}
