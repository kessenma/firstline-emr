// app/api/cli/info/route.ts
// GET → CliInfo { contract, commit } (@firstline/shared/cli; Phase 8 → CD13). No sign-in, no
// database, no counts, no names. Sends a Date header for `firstline doctor`'s clock check.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { cliInfo, cliInfoHeaders } from "@/lib/cli/info";

export async function GET() {
  return NextResponse.json(cliInfo(), { headers: cliInfoHeaders() });
}
