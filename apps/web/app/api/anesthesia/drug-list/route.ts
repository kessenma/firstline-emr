// app/api/anesthesia/drug-list/route.ts
// GET  the organization's drug pick list (empty: clients use the built-in list)
// POST add a drug, or change the one with this key (admins, with the feature on)
// A pick list, not a rulebook: a name, strengths stocked, the usual unit and route, marks.
// It holds no dose and no limit.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { validateDrugInput, type DrugListResponse } from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { anesthesiaErrorResponse, badRequest, listWriteGate, readGate, readJson } from "@/lib/anesthesia/http";
import { listDrugs, saveDrug } from "@/lib/anesthesia/service";

export async function GET(request: NextRequest) {
  try {
    const gate = await readGate(request);
    if (!gate.ok) return gate.response;
    return NextResponse.json({ drugs: await listDrugs(db) } satisfies DrugListResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "drug-list GET");
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await listWriteGate(request);
    if (!gate.ok) return gate.response;
    const parsed = validateDrugInput(await readJson(request));
    if (!parsed.ok) return badRequest(parsed.errors);
    return NextResponse.json({ drug: await saveDrug(db, parsed.value, gate.actor) });
  } catch (error) {
    return anesthesiaErrorResponse(error, "drug-list POST");
  }
}
