// app/api/admin/GET/statistics/summary/route.ts
//
// The admin Statistics section's summary: user counts, every clinician specialty, and activity
// (medical orders, notifications sent, signups in the last week and month). The answer is the
// shared StatisticsData, the same numbers the phone's Statistics screen shows. What each count
// means: lib/admin/statisticsSummary.ts.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { readStatisticsSummary } from "@/lib/admin/statisticsSummary";

export async function GET(request: NextRequest) {
  try {
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    const summary = await readStatisticsSummary(session);
    return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Error reading the statistics summary:", error);
    return NextResponse.json(
      { error: "Failed to read the statistics summary" },
      { status: 500 },
    );
  }
}
