// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// app/api/anesthesia/drug-names/route.ts
// Names to tick for a mission's drugs sheet (docs/features/anesthesia/drugs-on-a-mission, D5;
// phase DR4).
//
// GET ?missionId=   three lists of names: the organization's drug list, the templates in use
//                   with their drug buttons, and the drugs the records of earlier, completed
//                   missions name with the number of those missions.
//
// `missionId` left out or `org`: the organization's own sheet (an organization without missions).
//
// A read and nothing else: it stores nothing and ticks nothing. A name goes onto the sheet
// only through the sheet's own save (PUT /api/anesthesia/drug-sheet), which asks who keeps it.
//
// Who gets an answer is the sheet's ONE rule, lib/anesthesia/drugSheet.ts (`sheetAccess`),
// asked in lib/anesthesia/drugNames.ts: the people who keep the mission's sheet (its move
// `keep`), since only they can add a name. Someone who reads the sheet and does not keep it is
// refused exactly as the sheet's own save refuses them (403, the same sentence). Anyone else
// gets the answer of a mission that does not exist. The gate is the record's own (featureGate):
// not signed in is 401, the record switched off is 403, before anything the caller sent is read.
//
// The answer holds no amount, no unit, no patient, no case and no person.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { SHEET_KEEP_REFUSED_MESSAGE, isUuid, type DrugNamesResponse } from "@firstline/shared/anesthesia";
import { missionIdOf } from "@firstline/shared/my-cases";
import { readDrugNames } from "@/lib/anesthesia/drugNames";
import { NOT_FOUND, anesthesiaErrorResponse, featureGate, refuse } from "@/lib/anesthesia/http";

export async function GET(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    // The mission the request names: null for the organization's own; an id that is none is answered like no mission.
    const id = missionIdOf(request.nextUrl.searchParams.get("missionId"));
    if (id !== null && !isUuid(id)) return NOT_FOUND();
    const read = await readDrugNames(id === null ? null : id.toLowerCase(), gate.session);
    if (!read.ok) return read.why === "not_found" ? NOT_FOUND() : refuse("not_allowed", SHEET_KEEP_REFUSED_MESSAGE);
    return NextResponse.json(read.names satisfies DrugNamesResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "drug-names GET");
  }
}
