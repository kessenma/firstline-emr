// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// app/api/anesthesia/drug-sheet/route.ts
// A mission's drugs sheet (docs/features/anesthesia/drugs-on-a-mission, phases DR2 and DR2A).
//
// GET ?missionId=            the sheet: its rows, who keeps it, and what the caller may do.
// GET ?missionId=&rowId=     one row's history, newest first.
// PUT                        save one row: a new one (`add`), or the changed parts of a stored
//                            one (`rowId` with any of `onSite`, `needed`, `rest`).
// POST                       "Start from the drug list": adds the rows the sheet does not hold.
//
// `missionId` left out or `org`: the organization's own sheet (an organization without missions).
//
// Who gets an answer is decided in ONE place, lib/anesthesia/drugSheet.ts (`sheetAccess`): the
// mission's current members and admins read; the people who keep the sheet change it. Anyone
// else gets the answer of a mission that does not exist, and so does a row of another mission
// or of another demo space. The gate is the record's own (featureGate): not signed in is 401,
// the record switched off is 403, before anything the caller sent is read.
//
// The sheet is what people typed: nothing here adds, compares or converts a number, and the
// answer names no patient, no case and no author of a record.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import {
  SHEET_FULL_MESSAGE,
  SHEET_KEEP_REFUSED_MESSAGE,
  SHEET_ROW_EXISTS_MESSAGE,
  camelKeys,
  isUuid,
  validateDrugSheetSave,
  type DrugSheetHistoryResponse,
  type DrugSheetResponse,
  type DrugSheetSaveResponse,
} from "@firstline/shared/anesthesia";
import { missionIdOf } from "@firstline/shared/my-cases";
import { addFromDrugList, drugSheetHistory, readDrugSheet, saveDrugSheetRow } from "@/lib/anesthesia/drugSheet";
import { NOT_FOUND, anesthesiaErrorResponse, badRequest, featureGate, readJson, refuse } from "@/lib/anesthesia/http";

/** The mission a request names: null for the organization's own, undefined for an id that is none. */
function missionOf(value: unknown): string | null | undefined {
  const id = missionIdOf(value);
  if (id === null) return null;
  return isUuid(id) ? id.toLowerCase() : undefined;
}

export async function GET(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const missionId = missionOf(request.nextUrl.searchParams.get("missionId"));
    if (missionId === undefined) return NOT_FOUND();
    const rowId = request.nextUrl.searchParams.get("rowId");
    if (rowId !== null) {
      if (!isUuid(rowId)) return NOT_FOUND();
      const history = await drugSheetHistory(missionId, rowId.toLowerCase(), gate.session);
      if (!history) return NOT_FOUND();
      return NextResponse.json(history satisfies DrugSheetHistoryResponse);
    }
    const sheet = await readDrugSheet(missionId, gate.session);
    if (!sheet) return NOT_FOUND();
    return NextResponse.json(sheet satisfies DrugSheetResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "drug-sheet GET");
  }
}

export async function PUT(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const body = await readJson(request);
    const parsed = validateDrugSheetSave(body);
    if (!parsed.ok) return badRequest(parsed.errors);
    const missionId = missionOf(camelKeys(body)?.missionId);
    if (missionId === undefined) return NOT_FOUND();
    const saved = await saveDrugSheetRow(missionId, parsed.value, gate.session, gate.actor.name ?? "Someone");
    if (!saved.ok) {
      if (saved.why === "not_found") return NOT_FOUND();
      if (saved.why === "not_allowed") return refuse("not_allowed", SHEET_KEEP_REFUSED_MESSAGE);
      return refuse("id_conflict", saved.why === "exists" ? SHEET_ROW_EXISTS_MESSAGE : SHEET_FULL_MESSAGE);
    }
    return NextResponse.json(saved.response satisfies DrugSheetSaveResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "drug-sheet PUT");
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const body = camelKeys(await readJson(request));
    if (!body || body.fromDrugList !== true) return badRequest(["Send fromDrugList: true to add the rows of the drug list."]);
    const missionId = missionOf(body.missionId);
    if (missionId === undefined) return NOT_FOUND();
    const added = await addFromDrugList(missionId, gate.session, gate.actor.name ?? "Someone");
    if (!added.ok) return added.why === "not_found" ? NOT_FOUND() : refuse("not_allowed", SHEET_KEEP_REFUSED_MESSAGE);
    return NextResponse.json({ added: added.added, sheet: added.sheet });
  } catch (error) {
    return anesthesiaErrorResponse(error, "drug-sheet POST");
  }
}
