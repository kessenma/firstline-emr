// app/api/icd10/search/route.ts
//
// ICD-10-CM search for the note forms (and the problem list). Request and response shape are
// unchanged: GET ?q=<text> → { results: [{ code, description }] }. Matching lives in lib/codes.
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/db";
import { verifySessionFromRequest } from "@/lib/dal";
import { searchCodes, MIN_QUERY_LENGTH } from "@/lib/codes/search";
import { ICD10CM_SYSTEM } from "@/lib/codes/systems";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q");

    if (!query || query.length < MIN_QUERY_LENGTH) {
      return NextResponse.json({ results: [] });
    }

    const results = await searchCodes(pool, query, { system: ICD10CM_SYSTEM, limit: 50 });

    return NextResponse.json({
      results: results.map((r) => ({ code: r.code, description: r.display })),
    });
  } catch (error) {
    console.error("Error searching ICD10 codes:", error);
    return NextResponse.json(
      { error: "Failed to search ICD10 codes" },
      { status: 500 },
    );
  }
}
