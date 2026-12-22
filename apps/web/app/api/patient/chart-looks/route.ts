// app/api/patient/chart-looks/route.ts
//
// GET: the signed-in person's own 24-hour looks that are running now
// ({ looks: ChartLook[] }), so the web dashboard and the phone can open those charts without
// the join prompt and show the look's banner.

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { myActiveLooks } from "@/lib/patient/chartLooks";
import { startChartSyncSweep } from "@/lib/patient/chartSyncSweep";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Phones ask here on every start: make sure ended looks leave phones even where the
  // server's start hook (instrumentation.ts) didn't run.
  startChartSyncSweep();
  try {
    return NextResponse.json(
      { looks: await myActiveLooks(session.userId) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[chart-looks] read failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not read your 24-hour looks" }, { status: 500 });
  }
}
