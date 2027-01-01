// app/api/anesthesia/requests/route.ts
// Asking for anesthesia (docs/features/anesthesia/round-2/contract.md, Routes).
//
// GET ?missionId=   a mission's requests, open ones first: for the mission's current members
//                   and admins (`org`: the organization's own list)
// GET ?patientId=   a patient's requests: for whoever may open that chart; also whether the
//                   caller may ask now
// Both say, beside each request, what the caller may do with it (`about`): a screen shows its
// buttons from that and decides nothing itself.
// POST              ask for a patient: for whoever may open that patient's chart. One open
//                   request per patient (409 `request_open`, with the open one).
//
// A mission, a patient or a request the caller may not see is answered like one that does not
// exist. An open request opens no chart, for anyone. With the Beta feature off: 403.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import {
  isUuid,
  validateAnesthesiaRequest,
  type AnesthesiaRequestResponse,
  type AnesthesiaRequestsResponse,
} from "@firstline/shared/anesthesia";
import { missionIdOf } from "@firstline/shared/my-cases";
import {
  NOT_FOUND,
  anesthesiaErrorResponse,
  badRequest,
  featureGate,
  mayOpen,
  readJson,
} from "@/lib/anesthesia/http";
import { askForAnesthesia, listMissionRequests, listPatientRequests } from "@/lib/anesthesia/requests";

export async function GET(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const params = request.nextUrl.searchParams;
    const patientId = params.get("patientId");
    if (patientId !== null) {
      if (!isUuid(patientId)) return badRequest(["patientId must be a uuid."]);
      if (!(await mayOpen(gate.session, patientId, request))) return NOT_FOUND();
      const found = await listPatientRequests(patientId, gate.session);
      return NextResponse.json(found satisfies AnesthesiaRequestsResponse);
    }
    if (!params.has("missionId")) return badRequest(["Give a missionId or a patientId."]);
    const missionId = missionIdOf(params.get("missionId"));
    if (missionId !== null && !isUuid(missionId)) return NOT_FOUND();
    const found = await listMissionRequests(missionId, gate.session);
    if (!found) return NOT_FOUND();
    return NextResponse.json(found satisfies AnesthesiaRequestsResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "requests GET");
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const parsed = validateAnesthesiaRequest(await readJson(request));
    if (!parsed.ok) return badRequest(parsed.errors);
    if (!(await mayOpen(gate.session, parsed.value.patientId, request))) return NOT_FOUND();
    const made = await askForAnesthesia(parsed.value, gate.session);
    return NextResponse.json(made satisfies AnesthesiaRequestResponse, { status: 201 });
  } catch (error) {
    return anesthesiaErrorResponse(error, "requests POST");
  }
}
