// app/api/patient/unassigned-specialty/route.ts
//
// Patients with a specialty but no doctor of it yet (not discharged), for the
// dashboard's "Unassigned Specialty" view: the shared list fields only
// (lib/patient/listFields.ts), like every patient list.

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { patients } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { notArchivedPatient } from "@/lib/patient/archive";
import { patientListResponse } from "@/lib/patient/listPage";

export async function GET(request: NextRequest) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return await patientListResponse(
      request.url,
      session,
      and(
        eq(patients.hasSpecialtyWithoutDoctors, true),
        notArchivedPatient(),
      ),
    );
  } catch (error: any) {
    console.error(
      "[Error] Failed to fetch unassigned specialty patients:",
      error.message,
    );
    return NextResponse.json(
      {
        error: `Failed to fetch unassigned specialty patients: ${error.message}`,
      },
      { status: 500 },
    );
  }
}
