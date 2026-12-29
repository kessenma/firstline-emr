// app/api/anesthesia/requests/[id]/route.ts
// One request for anesthesia (docs/features/anesthesia/round-2/contract.md, Routes).
//
// GET    the request with its history: for whoever may see its mission's queue or open its
//        patient's chart
// PATCH  { action, toUserId? }: take, give_back, give_to, withdraw, close. Who may do which is
//        in @firstline/shared/anesthesia (leadRights.ts). Each writes one line of history.
//
// A request the caller may not see is answered like one that does not exist, on both methods.
// Taking a request puts the taker on the patient's care team; nothing else here opens a chart.
// With the Beta feature off: 403.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { isUuid, validateRequestAction, type AnesthesiaRequestResponse } from "@firstline/shared/anesthesia";
import { NOT_FOUND, anesthesiaErrorResponse, badRequest, featureGate, readJson } from "@/lib/anesthesia/http";
import { getRequest, moveRequest } from "@/lib/anesthesia/requests";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, props: Params) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const { id } = await props.params;
    const found = isUuid(id) ? await getRequest(id, gate.session, request) : null;
    if (!found) return NOT_FOUND();
    return NextResponse.json(found satisfies AnesthesiaRequestResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "request GET");
  }
}

export async function PATCH(request: NextRequest, props: Params) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const { id } = await props.params;
    if (!isUuid(id)) return NOT_FOUND();
    const parsed = validateRequestAction(await readJson(request));
    if (!parsed.ok) return badRequest(parsed.errors);
    const moved = await moveRequest(id, parsed.value, gate.session, request);
    return NextResponse.json(moved satisfies AnesthesiaRequestResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "request PATCH");
  }
}
