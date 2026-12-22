// app/api/admin/POST/chart-access-retention/route.ts
//
// POST { days } sets how long the record of chart access is kept (one of
// CHART_ACCESS_RETENTION_CHOICES). Rows older than that are removed by the retention sweep
// (lib/patient/chartAccessRecord.ts), which runs right after the change.

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { verifySessionFromRequest } from "@/lib/dal";
import { writeOrgProfile } from "@/lib/org/profileWrite";
import { invalidateOrgProfile } from "@/lib/org/profile";
import { purgeExpiredChartAccess } from "@/lib/patient/chartAccessRecord";
import { isRetentionChoice } from "@firstline/shared/care-team";

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!session.isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { days?: unknown } | null;
  const days = body?.days;
  if (!isRetentionChoice(days)) {
    return NextResponse.json({ error: "Pick one of the offered periods" }, { status: 400 });
  }

  try {
    await writeOrgProfile(db, { chartAccessRetentionDays: days }, session.userId);
    invalidateOrgProfile();
    const removed = await purgeExpiredChartAccess();
    return NextResponse.json({ retentionDays: days, removed });
  } catch (error) {
    console.error("[admin/chart-access-retention] failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not save the setting" }, { status: 500 });
  }
}
