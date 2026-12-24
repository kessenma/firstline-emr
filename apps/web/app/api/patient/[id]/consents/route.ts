// app/api/patient/[id]/consents/route.ts
//
// What the patient agreed to on the intake form (patient_consents), newest first.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { isValidUuid } from "@/lib/validation";
import { getPatientConsents } from "@/lib/org/legal";
import { denyUnlessChartAccess } from "@/lib/patient/chartAccessDb";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await props.params;
  if (!isValidUuid(id)) return NextResponse.json({ error: "Invalid patient ID format" }, { status: 400 });
  const denied = await denyUnlessChartAccess(session, id, request);
  if (denied) return denied;
  try {
    return NextResponse.json({ consents: await getPatientConsents(id) });
  } catch (error) {
    console.error("[patient][consents][GET]", error);
    return NextResponse.json({ consents: [] });
  }
}
