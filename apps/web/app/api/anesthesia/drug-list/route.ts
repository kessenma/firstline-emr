// app/api/anesthesia/drug-list/route.ts
// GET  the organization's drug pick list (empty: clients use the built-in list)
// POST add a drug, or change the one with this key (admins, with the feature on; round 2: a
//      person who leads a mission's anesthesia today too, while the organization's switch is
//      on). Every save that changes something writes one line of the list's history.
// A pick list, not a rulebook: a name, strengths stocked, the usual unit and route, marks.
// It holds no dose and no limit.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { validateDrugInput, type DrugListResponse } from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { anesthesiaErrorResponse, badRequest, listWriteGate, readGate, readJson } from "@/lib/anesthesia/http";
import { tellAdminsOfListChange } from "@/lib/anesthesia/round2Notices";
import { listDrugs, saveDrugChange } from "@/lib/anesthesia/service";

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
    const gate = await listWriteGate(request, "drug_list");
    if (!gate.ok) return gate.response;
    const parsed = validateDrugInput(await readJson(request));
    if (!parsed.ok) return badRequest(parsed.errors);
    const { drug, changed } = await saveDrugChange(db, parsed.value, gate.actor, gate);
    // Admins hear of a lead's change; a save that changed nothing is not one.
    if (changed && gate.as === "anesthesia_lead") {
      await tellAdminsOfListChange("drug_list", { id: gate.session.userId, name: drug.updatedByName ?? "Someone" });
    }
    return NextResponse.json({ drug });
  } catch (error) {
    return anesthesiaErrorResponse(error, "drug-list POST");
  }
}
