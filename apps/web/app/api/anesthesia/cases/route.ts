// app/api/anesthesia/cases/route.ts
// GET  ?patientId=  a patient's cases, newest first
// POST start a case; the client-made `id` makes it safe to send twice. Round 2: the body may
//      carry `kind` and `shortKind`; a short case is made running, today as its day. A
//      `missionId` is stored only when the patient has a case on that mission or the caller is
//      on it; otherwise the case is made with no mission
// Shapes and rules: packages/shared/src/anesthesia/api.ts, docs/features/anesthesia/contract.md

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { isUuid, validateCaseCreate, type CaseWriteResponse, type CasesResponse } from "@firstline/shared/anesthesia";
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
import { withAcceptedMission } from "@/lib/anesthesia/caseMission";
import { settleRequestsClosedByCase } from "@/lib/anesthesia/requests";
import { caseRowWithKind, listCasesWithKind, shortCaseDayFor } from "@/lib/anesthesia/round2Cases";
import { createCase, getCase } from "@/lib/anesthesia/service";

export async function GET(request: NextRequest) {
  try {
    const gate = await readGate(request);
    if (!gate.ok) return gate.response;
    const patientId = request.nextUrl.searchParams.get("patientId") ?? "";
    if (!isUuid(patientId)) return badRequest(["patientId must be a uuid."]);
    if (!(await mayOpen(gate.session, patientId, request))) return NOT_FOUND();
    return NextResponse.json({ cases: await listCasesWithKind(db, patientId) } satisfies CasesResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "cases GET");
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await writeGate(request);
    if (!gate.ok) return gate.response;
    const parsed = validateCaseCreate(await readJson(request));
    if (!parsed.ok) return badRequest(parsed.errors);
    // A case sent again is checked against the case the server already has.
    const existing = await getCase(db, parsed.value.id);
    if (!(await mayOpen(gate.session, parsed.value.patientId, request, existing))) return NOT_FOUND();
    // The mission the body names is stored only when the patient has a case on it or the caller
    // is on it (lib/anesthesia/caseMission.ts); otherwise the case is kept with no mission.
    const input = await withAcceptedMission(db, parsed.value, gate.actor.id);
    const made = await createCase(db, input, gate.actor, await shortCaseDayFor(db, input));
    const result = { ...made, case: await caseRowWithKind(db, made.case) };
    // A new case may have closed its patient's open request (a database trigger): the history
    // line and the asker's notice are written here. Never undoes the case.
    if (made.created) await settleRequestsClosedByCase(made.case.id).catch(() => 0);
    return NextResponse.json(result satisfies CaseWriteResponse, { status: result.created ? 201 : 200 });
  } catch (error) {
    return anesthesiaErrorResponse(error, "cases POST");
  }
}
