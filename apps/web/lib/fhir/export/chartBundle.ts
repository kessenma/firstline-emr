// lib/fhir/export/chartBundle.ts
//
// One chart as a FHIR `collection` Bundle download, shared by the chart route
// (`GET /api/patient/{id}/export/fhir`) and the data-exchange route the CLI uses
// (`GET /api/admin/data-exchange/patients/{ref}/bundle`, Phase 8): the same builder, file name
// and data_exchange_log row (counts only). Callers check access first.

import { NextResponse } from "next/server";
import { formatMrn } from "@firstline/shared/clinical";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { loadPatientExportData } from "./load";
import { buildPatientBundle, countBundle } from "./patientBundle";
import { logExport } from "./log";

export interface ChartExportWho {
  userId: string | null;
  userName: string | null;
  /** The command-line key the request came through (Phase 8, CD9). */
  cliKeyId?: string | null;
}

/** 200 with the Bundle, 404 for a missing patient, 500 (logged, content-free) on failure. */
export async function chartBundleResponse(patientId: string, who: ChartExportWho): Promise<NextResponse> {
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
