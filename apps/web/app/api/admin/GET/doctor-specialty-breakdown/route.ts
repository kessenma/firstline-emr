// app/api/admin/GET/doctor-specialty-breakdown/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { readDoctorSpecialtyCounts } from "@/lib/admin/doctorSpecialtyCounts";

export async function GET(request: NextRequest) {
  try {
    // Verify admin access
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    // Every specialty with the number of approved doctors listing it, in the list's order.
    // On a demo a visitor counts the seeded clinic and their own accounts only.
    const specialtyBreakdown = await readDoctorSpecialtyCounts(session.userId);

    return NextResponse.json({ specialtyBreakdown });
  } catch (error) {
    console.error("Error fetching doctor specialty breakdown:", error);
    return NextResponse.json(
      { error: "Failed to fetch clinician specialty breakdown" },
      { status: 500 },
    );
  }
}
