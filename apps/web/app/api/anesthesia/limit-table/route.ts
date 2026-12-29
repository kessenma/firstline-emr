// Docs: https://docs.firstline.care/clinicians/anesthesia/limit-check/
// app/api/anesthesia/limit-table/route.ts
// GET  which table of local anesthetic limits the organization picked (null: the check is off)
// POST pick a table, or the organization's own rows (admins, with the feature on)
//
// The server stores the choice only. The published tables' numbers ship in the apps
// (packages/shared/src/anesthesia/localAnestheticLimits.ts, each with its source), the check
// runs on the client, and no route here works out or returns a dose.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { validateLimitTableChoice, type LimitTableResponse } from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { anesthesiaErrorResponse, badRequest, listWriteGate, readGate, readJson } from "@/lib/anesthesia/http";
import { chooseLimitTable, currentLimitTable } from "@/lib/anesthesia/service";

export async function GET(request: NextRequest) {
  try {
    const gate = await readGate(request);
    if (!gate.ok) return gate.response;
    return NextResponse.json({ current: await currentLimitTable(db) } satisfies LimitTableResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "limit-table GET");
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await listWriteGate(request, "la_limit_tables");
    if (!gate.ok) return gate.response;
    const parsed = validateLimitTableChoice(await readJson(request));
    if (!parsed.ok) return badRequest(parsed.errors);
    const current = await chooseLimitTable(db, parsed.value, gate.actor);
    return NextResponse.json({ current } satisfies LimitTableResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "limit-table POST");
  }
}
