// app/api/admin/GET/chart-looks/route.ts
//
// Admins: every 24-hour look running now (who, which patient, why, until when), so one can be
// ended early (POST /api/admin/POST/end-chart-look). Finished looks are in the record of chart
// access (GET /api/admin/GET/chart-access?action=look).

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { activeLooksForAdmin } from "@/lib/patient/chartLooks";
import { chartAccessGrants } from "@/db/schema";
import { demoVisitorRowFilter } from "@/lib/demo/visitorTargets";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!session.isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    // A demo shows each visitor the seeded staff's looks and their own, not other visitors'.
    const visible = await demoVisitorRowFilter(chartAccessGrants.userId, session.userId);
    return NextResponse.json(
      { looks: await activeLooksForAdmin(new Date(), visible) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[admin/chart-looks] read failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not read the 24-hour looks" }, { status: 500 });
  }
}
