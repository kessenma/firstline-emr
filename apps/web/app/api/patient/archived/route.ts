// app/api/patient/archived/route.ts
//
// Discharged patients for the dashboard's archive view: the shared list fields
// only (lib/patient/listFields.ts), like every patient list.

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { patients } from "@/db/schema";
import { eq } from "drizzle-orm";
import { PatientStatusList } from "@/data/patientStatus.enum";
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
      eq(patients.status, PatientStatusList.POST_OP_DISCHARGED),
    );
  } catch (error: any) {
    console.error("[Error] Failed to fetch archived patients:", error.message);
    return NextResponse.json(
      { error: `Failed to fetch archived patients: ${error.message}` },
      { status: 500 },
    );
  }
}
