// Docs: https://docs.firstline.care/clinicians/prescriptions/
// app/api/anesthesia/given/route.ts
// GET ?patientId=  what was given in theatre: for each of the patient's cases, the doses that
//                  are not struck, as charted (drug, dose and unit as typed, route, time).
//
// A read and nothing else. It copies nothing into prescriptions or medication orders, adds
// nothing up and sends nothing anywhere. The chart's Medications draws its "Given in theatre"
// list from it (components/patient-chart/Medications/GivenInTheatre.tsx).
//
// Who gets an answer: a signed-in, approved account, while the beta feature is on, that may open
// this patient's chart today. The chart rule decides that (denyUnlessChartAccess,
// lib/patient/chartAccessDb.ts) and this file adds no rule of its own. A patient the account may
// not open is answered exactly like a patient that does not exist.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { givenInTheatreRows, isUuid, type GivenInTheatreResponse } from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { anesthesiaErrorResponse, badRequest, featureGate } from "@/lib/anesthesia/http";
import { listCases, listEntries } from "@/lib/anesthesia/service";
import { denyUnlessChartAccess } from "@/lib/patient/chartAccessDb";

export async function GET(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const patientId = request.nextUrl.searchParams.get("patientId") ?? "";
    if (!isUuid(patientId)) return badRequest(["patientId must be a uuid."]);
    const denied = await denyUnlessChartAccess(gate.session, patientId, request);
    if (denied) return denied;
    const cases = await listCases(db, patientId);
    const withDoses = await Promise.all(
      cases.map(async (c) => ({ case: c, doses: await listEntries(db, "case_doses", { caseId: c.id }) })),
    );
    return NextResponse.json({ cases: givenInTheatreRows(withDoses) } satisfies GivenInTheatreResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "given GET");
  }
}
