// app/api/patient/[id]/export/route.ts
//
// GET /api/patient/{id}/export?mode=full|anon → the rows the printable chart needs, shaped for
// Full or Anonymous (lib/export/chartPdf.ts). Access: the same check as the chart's own reads
// (checkPatientAccess: a signed-in, approved account through NextAuth or a mobile token, a uuid
// patient id, an existing patient). Notes: finished ones only; drafts stay out.

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { checkPatientAccess } from "@/lib/clinical/access";
import { buildExportPayload } from "@/lib/export/chartPdf";
import { loadChartPdfRows } from "@/lib/export/loadChartPdf";
import { recordChartAccess, requestSource } from "@/lib/patient/chartAccessRecord";

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const { id: patientId } = await props.params;
    // Recorded below as an export, not as an open.
    const access = await checkPatientAccess(request, patientId, { recordsItself: "export" });
    if (!access.ok) return access.response;

    const mode = request.nextUrl.searchParams.get("mode") === "anon" ? "anon" : "full";

    const rows = await loadChartPdfRows(db, patientId);
    if (!rows) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 });
    }

    await recordChartAccess({
      userId: access.session.userId,
      patientId,
      action: "export",
      source: requestSource(request),
    });

    // Anonymous leaves out names, contact details, staff and message text.
    return NextResponse.json(buildExportPayload(rows, mode), { status: 200 });
  } catch (error) {
    console.error("[Error] Failed to export patient data:", error);
    return NextResponse.json(
      { error: "Failed to export patient data" },
      { status: 500 },
    );
  }
}
