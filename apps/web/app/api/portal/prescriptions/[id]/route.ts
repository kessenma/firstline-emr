// apps/web/app/api/portal/prescriptions/[id]/route.ts
//
// GET: one prescription the care team sent to the signed-in patient, with the pharmacy QR and
// no access code asked (D22; contract → Patient portal API, Phase 7). An id that isn't one of
// this patient's sent prescriptions, or isn't an id at all, gets the same 404
// {code: "not_found"}. Reading it doesn't stamp `patient_link_opened_at`. 401 without a live
// session.

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { getPortalPrescription } from "@/lib/portal/documents";
import { requirePortalSession } from "@/lib/portal/session/read";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const { id } = await context.params;
    const prescription = await getPortalPrescription(auth.session.patientId, id);
    if (!prescription) {
      return NextResponse.json<PortalErrorBody>(
        { code: "not_found" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(prescription, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[portal prescription] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not read the prescription" }, { status: 500 });
  }
}
