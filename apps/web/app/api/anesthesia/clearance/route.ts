// Docs: https://docs.firstline.care/clinicians/anesthesia/before/
// app/api/anesthesia/clearance/route.ts
// The two clearances of one patient (plan D16): "Triage: cleared" and "Anesthesia: ready".
//
// GET  ?patientId=  both marks, the setting in use and what is still missing before the status
//      can be set to "Pre-Op / Cleared". For an account that may open the chart.
// POST { patientId, cleared }  triage gives its mark by hand, or takes it back. Only when the
//      organization asks for both clearances; with any other setting the status says it.
//      For triage staff and admins, with the feature on.
//
// "Anesthesia: ready" is never set here: it is read from the newest assessment.
// Rules: packages/shared/src/anesthesia/webClearance.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import {
  TRIAGE_MARK_NOT_ALLOWED,
  TRIAGE_MARK_NOT_NEEDED,
  camelKeys,
  canGiveTriageMark,
  isUuid,
  type PatientClearanceResponse,
} from "@firstline/shared/anesthesia";
import { TriageMarkNotNeeded, patientClearance, setTriageMark } from "@/lib/anesthesia/clearance";
import {
  NOT_FOUND,
  anesthesiaErrorResponse,
  badRequest,
  featureGate,
  mayOpen,
  readGate,
  readJson,
  refuse,
} from "@/lib/anesthesia/http";

export async function GET(request: NextRequest) {
  try {
    const gate = await readGate(request);
    if (!gate.ok) return gate.response;
    const patientId = request.nextUrl.searchParams.get("patientId") ?? "";
    if (!isUuid(patientId)) return badRequest(["patientId must be a uuid."]);
    if (!(await mayOpen(gate.session, patientId, request))) return NOT_FOUND();
    const clearance = await patientClearance(patientId);
    if (!clearance) return NOT_FOUND();
    return NextResponse.json(clearance satisfies PatientClearanceResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "clearance GET");
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    if (!canGiveTriageMark(gate.session.accountType, gate.session.isAdmin)) {
      return refuse("not_allowed", TRIAGE_MARK_NOT_ALLOWED);
    }
    const body = camelKeys(await readJson(request));
    const patientId = body?.patientId;
    const errors: string[] = [];
    if (!isUuid(patientId)) errors.push("patientId must be a uuid.");
    if (typeof body?.cleared !== "boolean") errors.push("cleared must be true or false.");
    if (errors.length > 0 || !isUuid(patientId)) return badRequest(errors);
    const clearance = await setTriageMark(patientId, body?.cleared === true, gate.actor);
    if (!clearance) return NOT_FOUND();
    return NextResponse.json(clearance satisfies PatientClearanceResponse);
  } catch (error) {
    if (error instanceof TriageMarkNotNeeded) return refuse("invalid", TRIAGE_MARK_NOT_NEEDED);
    return anesthesiaErrorResponse(error, "clearance POST");
  }
}
