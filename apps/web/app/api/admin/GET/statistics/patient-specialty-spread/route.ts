// app/api/admin/GET/statistics/patient-specialty-spread/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { countSpecialties, statisticsSpecialtyNames } from "@/lib/admin/doctorSpecialtyCounts";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { patientSpecialtyNames } from "@/lib/specialties/read";

export async function GET(request: NextRequest) {
  try {
    // Verify admin access
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    // Get all patients with their specialties arrays
    const allPatients = await db
      .select({
        specialties: patientSpecialtyNames(),
      })
      .from(patients)
      // On a demo, a visitor counts their own copies (lib/demo/spaceFilter.ts).
      .where(demoSpaceFilter(patients.demoSpace, session));

    // Every specialty the catalogue offers for patients (fields in use, org-modules F21), with
    // its count; 0 for none.
    const specialtyBreakdown = countSpecialties(
      allPatients.map((patient) => patient.specialties),
      await statisticsSpecialtyNames("patients"),
    );

    return NextResponse.json({ specialtyBreakdown });
  } catch (error) {
    console.error("Error fetching patient specialty breakdown:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
