// app/api/patient/[id]/chart-look/route.ts
//
// POST { reason }: start a 24-hour look at this chart (rules: @firstline/shared/care-team
// chart-look.ts). For someone the chart rule refuses (a doctor outside the care team and
// specialties). The reason is required and goes into the record of chart access with the start.
//
//   201 { look }   started
//   200 { look }   one is already running (returned as it is)
//   400            no usable reason
//   404            no such patient
//   409            this person can open the chart anyway; no look needed

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { startChartLook } from "@/lib/patient/chartLooks";
import { requestSource } from "@/lib/patient/chartAccessRecord";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: patientId } = await props.params;
  if (!UUID.test(patientId)) {
    return NextResponse.json({ error: "Invalid patient ID format" }, { status: 400 });
  }
  const body = (await request.json().catch(() => null)) as { reason?: unknown } | null;

  try {
    const result = await startChartLook(session, patientId, body?.reason, requestSource(request));
    switch (result.kind) {
      case "started":
        return NextResponse.json({ look: result.look }, { status: 201 });
      case "running":
        return NextResponse.json({ look: result.look }, { status: 200 });
      case "bad-reason":
        return NextResponse.json({ error: result.message }, { status: 400 });
      case "missing":
        return NextResponse.json({ error: "Patient Not Found" }, { status: 404 });
      case "not-needed":
        return NextResponse.json(
          { error: "You can already open this chart; no 24-hour look is needed." },
          { status: 409 },
        );
    }
  } catch (error) {
    console.error("[chart-look] start failed", { patientId, error: error instanceof Error ? error.message : error });
    return NextResponse.json({ error: "Could not start the 24-hour look" }, { status: 500 });
  }
}
