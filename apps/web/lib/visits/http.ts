// lib/visits/http.ts
// Shared bits of the visit and observation routes: the error → status mapping and reading a
// request body as JSON.
import { NextResponse } from "next/server";
import { VisitsError } from "./service";

/** 404 for a missing patient, 409 for a clash with what the server holds, 400 for bad input. */
export function visitsErrorResponse(error: unknown, label: string): NextResponse {
  if (error instanceof VisitsError) {
    switch (error.code) {
      case "patient_not_found":
        return NextResponse.json({ error: "Patient Not Found" }, { status: 404 });
      case "mission_not_found":
      case "invalid":
        return NextResponse.json({ error: "Invalid request", details: [error.message] }, { status: 400 });
      case "restore_not_allowed":
        return NextResponse.json({ error: error.message, code: error.code }, { status: 403 });
      default:
        return NextResponse.json({ error: error.message, code: error.code }, { status: 409 });
    }
  }
  // The message only: error objects from the driver can carry row values.
  console.error(`[visits][${label}] failed:`, error instanceof Error ? error.message : error);
  return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
}

export async function readJson(request: Request): Promise<unknown> {
  return request.json().catch(() => null);
}
