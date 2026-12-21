// app/api/admin/GET/chart-access/route.ts
//
// The record of chart access for admins (web admin, "Chart Access Record"): who opened which
// chart, when, from the web or a phone, and the reasons given for 24-hour looks.
//
//   ?userId=&patientId=&patient=<name part>&from=<ISO>&to=<ISO>&action=&page=&limit=
//   &format=csv   the whole filtered record (up to CSV_ROWS_MAX rows) as a CSV file
//   &people=1     also list the people who appear in the record (the person filter)
//
// Reading the record also runs the retention sweep (at most once a day).

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import {
  PAGE_SIZE_MAX,
  chartAccessCsv,
  chartAccessPeople,
  parseChartAccessFilters,
  readChartAccessForExport,
  readChartAccessPage,
} from "@/lib/patient/chartAccessQuery";
import {
  chartAccessRetentionDays,
  purgeExpiredChartAccessSoon,
} from "@/lib/patient/chartAccessRecord";
import { chartAccessLog } from "@/db/schema";
import { demoVisitorRowFilter } from "@/lib/demo/visitorTargets";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!session.isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    await purgeExpiredChartAccessSoon();
    const params = request.nextUrl.searchParams;
    // A demo shows each visitor the seeded staff's entries and their own, not other visitors'.
    const visible = await demoVisitorRowFilter(chartAccessLog.userId, session.userId);
    const filters = { ...parseChartAccessFilters(params), visible };

    if (params.get("format") === "csv") {
      const rows = await readChartAccessForExport(filters);
      const stamp = new Date().toISOString().slice(0, 10);
      return new NextResponse(chartAccessCsv(rows), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="chart-access-${stamp}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const rawPage = Number(params.get("page") ?? 1);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.trunc(rawPage) : 1;
    const rawLimit = Number(params.get("limit") ?? 50);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.trunc(rawLimit), 1), PAGE_SIZE_MAX)
      : 50;

    const [{ rows, total }, retentionDays, people] = await Promise.all([
      readChartAccessPage(filters, page, limit),
      chartAccessRetentionDays(),
      params.get("people") === "1" ? chartAccessPeople(visible) : Promise.resolve(undefined),
    ]);
    return NextResponse.json(
      { rows, total, page, limit, retentionDays, ...(people ? { people } : {}) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[admin/chart-access] read failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not read the chart access record" }, { status: 500 });
  }
}
