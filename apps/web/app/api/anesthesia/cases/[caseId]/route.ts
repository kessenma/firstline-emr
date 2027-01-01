// app/api/anesthesia/cases/[caseId]/route.ts
// GET   the whole record of one case: the case, its staff and everything charted on it
//       (round 2: with the case's kind, its drip entries and its handoffs)
// PATCH what may change on a case: skipped steps, a forward status (with the signature), the
//       visit link, and who is charting (a handover, or a take-over that the server records)
// Shapes and rules: packages/shared/src/anesthesia/api.ts, docs/features/anesthesia/contract.md

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import {
  isUuid,
  validateCasePatch,
  type CaseRecordResponse,
  type CaseWriteResponse,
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
import { caseRowWithKind, getCaseRecordRound2 } from "@/lib/anesthesia/round2Cases";
import { getCase, updateCase } from "@/lib/anesthesia/service";

type Params = { params: Promise<{ caseId: string }> };

export async function GET(request: NextRequest, props: Params) {
  try {
    const gate = await readGate(request);
    if (!gate.ok) return gate.response;
    const { caseId } = await props.params;
    const found = isUuid(caseId) ? await getCase(db, caseId) : null;
    if (!found || !(await mayOpen(gate.session, found.patientId, request, found))) return NOT_FOUND();
    const record = await getCaseRecordRound2(db, caseId);
    if (!record) return NOT_FOUND();
    return NextResponse.json(record satisfies CaseRecordResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "case GET");
  }
}

export async function PATCH(request: NextRequest, props: Params) {
  try {
    const gate = await writeGate(request);
    if (!gate.ok) return gate.response;
    const { caseId } = await props.params;
    const parsed = validateCasePatch(await readJson(request));
    if (!parsed.ok) return badRequest(parsed.errors);
    const found = isUuid(caseId) ? await getCase(db, caseId) : null;
    if (!found || !(await mayOpen(gate.session, found.patientId, request, found))) return NOT_FOUND();
    const changed = await updateCase(db, caseId, parsed.value, gate.actor);
    const result = { ...changed, case: await caseRowWithKind(db, changed.case) };
    return NextResponse.json(result satisfies CaseWriteResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "case PATCH");
  }
}
