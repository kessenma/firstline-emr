// app/api/anesthesia/[table]/route.ts
// The entry tables of the record. [table] is one of: staff, events, doses, fluids, readings,
// checklist, controlled-drugs, assessments (ENTRY_ROUTE_SEGMENTS in the shared package).
//
// GET  ?caseId=  the entries of a case, oldest first, struck ones included
//      (assessments also take ?patientId=)
// POST one entry with its client-made `id`; the same id again changes nothing
//
// There is no PUT and no DELETE: an entry is stored once and then only struck
// (PATCH /api/anesthesia/[table]/[id]). Rules: docs/features/anesthesia/contract.md

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import {
  ENTRY_ROUTE_SEGMENTS,
  isEntrySegment,
  isUuid,
  validateEntryInput,
  type EntriesResponse,
  type EntryWriteResponse,
} from "@firstline/shared/anesthesia";
import { db } from "@/db";
import {
  NOT_FOUND,
  anesthesiaErrorResponse,
  badRequest,
  mayOpen,
  readGate,
  readJson,
  writeGate,
} from "@/lib/anesthesia/http";
import { createEntry, getCase, listEntries } from "@/lib/anesthesia/service";

type Params = { params: Promise<{ table: string }> };

export async function GET(request: NextRequest, props: Params) {
  try {
    const gate = await readGate(request);
    if (!gate.ok) return gate.response;
    const { table: segment } = await props.params;
    if (!isEntrySegment(segment)) return NOT_FOUND();
    const table = ENTRY_ROUTE_SEGMENTS[segment];
    const caseId = request.nextUrl.searchParams.get("caseId");
    const patientId = request.nextUrl.searchParams.get("patientId");

    if (caseId) {
      const found = isUuid(caseId) ? await getCase(db, caseId) : null;
      if (!found || !(await mayOpen(gate.session, found.patientId, request, found))) return NOT_FOUND();
      return NextResponse.json({ entries: await listEntries(db, table, { caseId }) } satisfies EntriesResponse);
    }
    if (table === "anesthesia_assessments" && patientId) {
      if (!isUuid(patientId)) return badRequest(["patientId must be a uuid."]);
      if (!(await mayOpen(gate.session, patientId, request))) return NOT_FOUND();
      return NextResponse.json({ entries: await listEntries(db, table, { patientId }) } satisfies EntriesResponse);
    }
    return badRequest([table === "anesthesia_assessments" ? "Give a caseId or a patientId." : "Give a caseId."]);
  } catch (error) {
    return anesthesiaErrorResponse(error, "entries GET");
  }
}

export async function POST(request: NextRequest, props: Params) {
  try {
    const gate = await writeGate(request);
    if (!gate.ok) return gate.response;
    const { table: segment } = await props.params;
    if (!isEntrySegment(segment)) return NOT_FOUND();
    const table = ENTRY_ROUTE_SEGMENTS[segment];
    const parsed = validateEntryInput(table, await readJson(request));
    if (!parsed.ok) return badRequest(parsed.errors);

    const value = parsed.value as { caseId: string | null; patientId?: string };
    const found = value.caseId ? await getCase(db, value.caseId) : null;
    // An entry belongs to its case's patient; an assessment names its patient itself.
    const patientId = table === "anesthesia_assessments" ? (value.patientId ?? "") : (found?.patientId ?? "");
    if (table !== "anesthesia_assessments" && !found) return NOT_FOUND();
    if (!(await mayOpen(gate.session, patientId, request, found))) return NOT_FOUND();

    const result = await createEntry(db, table, parsed.value, gate.actor);
    return NextResponse.json(result satisfies EntryWriteResponse, { status: result.created ? 201 : 200 });
  } catch (error) {
    return anesthesiaErrorResponse(error, "entries POST");
  }
}
