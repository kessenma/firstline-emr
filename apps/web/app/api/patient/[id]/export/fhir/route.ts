// app/api/patient/[id]/export/fhir/route.ts
//
// GET /api/patient/{id}/export/fhir → the chart as a FHIR R4 `collection` Bundle (download).
// Same check as GET /api/patient/{id}/export: a signed-in account (web session or mobile token),
// a uuid patient id, an existing patient (checkPatientAccess). Kyle: whoever can export the PDF
// may export the FHIR file. Each download writes a data_exchange_log row with counts only.

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { formatMrn } from "@firstline/shared/clinical";
import { checkPatientAccess } from "@/lib/clinical/access";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { loadPatientExportData } from "@/lib/fhir/export/load";
import { buildPatientBundle, countBundle } from "@/lib/fhir/export/patientBundle";
import { logExport } from "@/lib/fhir/export/log";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id: patientId } = await props.params;
  const access = await checkPatientAccess(request, patientId);
  if (!access.ok) return access.response;
  const who = { userId: access.user.id, userName: access.user.name ?? null };

  try {
    const data = await loadPatientExportData(patientId);
    if (!data) return NextResponse.json({ error: "Patient Not Found" }, { status: 404 });

    const bundle = buildPatientBundle(data, {
      serverUrl: getServerBaseUrl(),
      now: () => new Date(),
    });
    await logExport({
      action: "export",
      outcome: "succeeded",
      ...who,
      counts: countBundle(bundle),
      detail: "fhir-bundle",
    });

    const mrn = typeof data.patient.mrn === "number" ? formatMrn(data.patient.mrn) : "record";
    return new NextResponse(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/fhir+json; charset=utf-8",
        "Content-Disposition": `attachment; filename="firstline-patient-${mrn}-fhir.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    // The error class only: messages can carry row values.
    const kind = error instanceof Error ? error.name : "UnknownError";
    console.error("[fhir-export] chart export failed:", kind);
    await logExport({ action: "export", outcome: "failed", ...who, detail: kind }).catch(() => {});
    return NextResponse.json({ error: "Failed to export patient data" }, { status: 500 });
  }
}
