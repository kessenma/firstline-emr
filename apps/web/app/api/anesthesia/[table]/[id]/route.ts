// app/api/anesthesia/[table]/[id]/route.ts
// PATCH the only change a stored entry takes: a strike (status entered_in_error, with when and
//       by whom). A staff row also takes its end time, once. Any other field is refused: a
//       correction is a new entry whose `replaces` points at the old one.
// There is no DELETE: nothing on the record is removed.
// Rules: docs/features/anesthesia/contract.md

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import {
  SERVER_ENTRY_ROUTE_SEGMENTS,
  isServerEntrySegment,
  isUuid,
  validateServerEntryPatch,
  type ServerEntryWriteResponse,
} from "@firstline/shared/anesthesia";
import { db } from "@/db";
import {
  NOT_FOUND,
  anesthesiaErrorResponse,
  mayOpen,
  readJson,
  refuse,
  writeGate,
} from "@/lib/anesthesia/http";
import { getCase, locateEntry, updateEntry } from "@/lib/anesthesia/service";

type Params = { params: Promise<{ table: string; id: string }> };

export async function PATCH(request: NextRequest, props: Params) {
  try {
    const gate = await writeGate(request);
    if (!gate.ok) return gate.response;
    const { table: segment, id } = await props.params;
    if (!isServerEntrySegment(segment) || !isUuid(id)) return NOT_FOUND();
    const table = SERVER_ENTRY_ROUTE_SEGMENTS[segment];
    const parsed = validateServerEntryPatch(table, await readJson(request));
    // An edit is not a malformed request: it is the one thing an entry never takes.
    if (!parsed.ok) return refuse("append_only", "An entry can't be changed, only struck.", parsed.errors);

    const where = await locateEntry(db, table, id);
    if (!where) return NOT_FOUND();
    const found = where.caseId ? await getCase(db, where.caseId) : null;
    if (!(await mayOpen(gate.session, where.patientId, request, found))) return NOT_FOUND();

    const result = await updateEntry(db, table, id, parsed.value, gate.actor);
    return NextResponse.json(result satisfies ServerEntryWriteResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "entry PATCH");
  }
}
