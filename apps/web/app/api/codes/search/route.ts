// app/api/codes/search/route.ts
//
// Code search over every list in code_concepts: GET ?system=<loinc | rxnorm | icd10cm, or the
// system URI>&q=<text>[&limit=<1-50>] → { system, results: [{ code, display }] }. Signed-in,
// approved accounts only. The rules live in lib/codes/searchRequest.ts. /api/icd10/search keeps
// its own shape for the note forms.
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/db";
import { verifySessionFromRequest } from "@/lib/dal";
import { codeSearchReply } from "@/lib/codes/searchRequest";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  const { searchParams } = new URL(request.url);
  const { status, body } = await codeSearchReply(session, searchParams, pool);
  return NextResponse.json(body, { status });
}
