// app/api/anesthesia/cases/route.ts
// GET  ?patientId=  a patient's cases, newest first
// POST start a case; the client-made `id` makes it safe to send twice
// Shapes and rules: packages/shared/src/anesthesia/api.ts, docs/features/anesthesia/contract.md

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { isUuid, validateCaseInput, type CaseWriteResponse, type CasesResponse } from "@firstline/shared/anesthesia";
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
import { createCase, getCase, listCases } from "@/lib/anesthesia/service";

export async function GET(request: NextRequest) {
  try {
    const gate = await readGate(request);
    if (!gate.ok) return gate.response;
    const patientId = request.nextUrl.searchParams.get("patientId") ?? "";
    if (!isUuid(patientId)) return badRequest(["patientId must be a uuid."]);
    if (!(await mayOpen(gate.session, patientId, request))) return NOT_FOUND();
    return NextResponse.json({ cases: await listCases(db, patientId) } satisfies CasesResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "cases GET");
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await writeGate(request);
    if (!gate.ok) return gate.response;
    const parsed = validateCaseInput(await readJson(request));
    if (!parsed.ok) return badRequest(parsed.errors);
    // A case sent again is checked against the case the server already has.
    const existing = await getCase(db, parsed.value.id);
    if (!(await mayOpen(gate.session, parsed.value.patientId, request, existing))) return NOT_FOUND();
    const result = await createCase(db, parsed.value, gate.actor);
    return NextResponse.json(result satisfies CaseWriteResponse, { status: result.created ? 201 : 200 });
  } catch (error) {
    return anesthesiaErrorResponse(error, "cases POST");
  }
}
