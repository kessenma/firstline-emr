// Docs: https://docs.firstline.care/clinicians/exporting/ https://docs.firstline.care/openemr/export/
// app/api/patient/[id]/export/fhir/route.ts
//
// GET /api/patient/{id}/export/fhir → the chart as a FHIR R4 `collection` Bundle (download).
// Same check as GET /api/patient/{id}/export: a signed-in account (web session or mobile token),
// a uuid patient id, an existing patient (checkPatientAccess). Kyle: whoever can export the PDF
// may export the FHIR file. Each download writes a data_exchange_log row with counts only.
// The Bundle, file name and log row come from lib/fhir/export/chartBundle.ts, shared with the
// data-exchange route the command line uses.

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { checkPatientAccess } from "@/lib/clinical/access";
import { chartBundleResponse } from "@/lib/fhir/export/chartBundle";
import { recordChartAccess, requestSource } from "@/lib/patient/chartAccessRecord";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id: patientId } = await props.params;
  // Recorded below as an export, not as an open.
  const access = await checkPatientAccess(request, patientId, { recordsItself: "export" });
  if (!access.ok) return access.response;
  await recordChartAccess({
    userId: access.session.userId,
    patientId,
    action: "export",
    source: requestSource(request),
  });
  return chartBundleResponse(patientId, { userId: access.user.id, userName: access.user.name ?? null });
}
