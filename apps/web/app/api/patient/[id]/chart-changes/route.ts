// app/api/patient/[id]/chart-changes/route.ts
// GET the chart change record of one patient (patient portal D13, contract.md → Staff side):
// who changed the patient's details or list items, when, through what, and each field before and
// after, newest first. `?target=<list item id>` gives one item's changes, `?target=patient` the
// details block's. Staff session or Bearer token, and the chart rule (a chart the user can't open
// answers 404, as for a missing patient).

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { checkPatientAccess, UUID_REGEX } from "@/lib/clinical/access";
import { listChartChanges, type ChartChangeView } from "@/lib/patient/chartChanges";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const { id: patientId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;

    const target = new URL(request.url).searchParams.get("target");
    if (target !== null && target !== "patient" && !UUID_REGEX.test(target)) {
      return NextResponse.json({ error: "Unknown target" }, { status: 400 });
    }
    const changes: ChartChangeView[] = await listChartChanges(db, patientId, {
      target: target ?? undefined,
    });
    return NextResponse.json({ changes });
  } catch (error) {
    console.error("[chart-changes][GET] failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
