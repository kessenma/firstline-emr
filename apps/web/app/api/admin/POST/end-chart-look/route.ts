// app/api/admin/POST/end-chart-look/route.ts
//
// POST { lookId, reason? }: an admin ends someone's 24-hour look now. From then on the chart
// rule refuses that person again (until they join the care team or start a new look with a new
// reason). The end and the admin's reason go into the record of chart access.

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { endChartLook } from "@/lib/patient/chartLooks";
import { requestSource } from "@/lib/patient/chartAccessRecord";
import { chartAccessGrants } from "@/db/schema";
import { isAnotherVisitorsRow } from "@/lib/demo/visitorTargets";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!session.isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { lookId?: unknown; reason?: unknown } | null;
  const lookId = typeof body?.lookId === "string" && UUID.test(body.lookId) ? body.lookId : null;
  if (!lookId) return NextResponse.json({ error: "Which look?" }, { status: 400 });

  try {
    // A demo answers a look of another visitor's own account like a missing one.
    if (
      await isAnotherVisitorsRow(
        session.userId,
        chartAccessGrants,
        chartAccessGrants.id,
        chartAccessGrants.userId,
        lookId,
      )
    ) {
      return NextResponse.json({ error: "No such look" }, { status: 404 });
    }
    const result = await endChartLook(session, lookId, body?.reason, requestSource(request));
    if (result.kind === "missing") return NextResponse.json({ error: "No such look" }, { status: 404 });
    if (result.kind === "already-ended") {
      return NextResponse.json({ error: "This look has already ended" }, { status: 409 });
    }
    return NextResponse.json({ look: result.look });
  } catch (error) {
    console.error("[admin/end-chart-look] failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not end the look" }, { status: 500 });
  }
}
