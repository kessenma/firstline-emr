// Docs: https://docs.firstline.care/openemr/connect/
// app/api/admin/data-exchange/connection/route.ts
// The OpenEMR connection (lib/fhir/remote/api.ts). GET: the connection and its status. POST: step
// 1, check the address, register Firstline's two clients, make the pull key (201; 409 if one is
// connected). PATCH: the document category. DELETE: disconnect (forgets keys and tokens, keeps
// external_identifiers). Admin only; logged (D19); 503 without FHIR_CONNECTION_KEY.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { loadConnection } from "@/lib/fhir/remote/connection";
import { errorJson } from "./_lib/guard";
import { connect, connectionResult, disconnect, guard, logConnection, updateConnection } from "./_lib/service";

async function readJson(request: Request): Promise<unknown | Response> {
  try {
    return await request.json();
  } catch {
    return errorJson(400, "Send JSON");
  }
}

export async function GET(request: Request) {
  return guard(request, "connection_view", async (actor) => {
    const row = await loadConnection();
    await logConnection(actor, { action: "connection_view", outcome: "succeeded", connectionId: row?.id ?? null });
    return NextResponse.json(await connectionResult(row));
  });
}

export async function POST(request: Request) {
  return guard(request, "connect", async (actor) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return NextResponse.json(await connect(actor, body), { status: 201 });
  });
}

export async function PATCH(request: Request) {
  return guard(request, "connection_update", async (actor) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return NextResponse.json(await updateConnection(actor, body));
  });
}

export async function DELETE(request: Request) {
  return guard(request, "disconnect", async (actor) => {
    await disconnect(actor);
    return new Response(null, { status: 204 });
  });
}
