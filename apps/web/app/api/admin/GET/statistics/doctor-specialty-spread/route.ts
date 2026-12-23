// app/api/admin/GET/statistics/doctor-specialty-spread/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { readDoctorSpecialtyCounts } from "@/lib/admin/doctorSpecialtyCounts";

export async function GET(request: NextRequest) {
  try {
    // Verify admin access
    const session = await verifySessionFromRequest(request);
    if (!session || !session.isAdmin) {
      return NextResponse.json(
        { message: "Unauthorized access" },
        { status: 403 },
      );
    }

    // Approved doctors per specialty, most first, for the chart. On a demo a visitor counts
    // the seeded clinic and their own accounts only.
    const chartData = await readDoctorSpecialtyCounts(session.userId);
    chartData.sort((a, b) => b.count - a.count);

    return NextResponse.json({ specialtyBreakdown: chartData });
  } catch (error) {
    console.error("Error fetching doctor specialty breakdown:", error);
    return NextResponse.json(
      { error: "Failed to fetch clinician specialty breakdown" },
      { status: 500 },
    );
  }
}
