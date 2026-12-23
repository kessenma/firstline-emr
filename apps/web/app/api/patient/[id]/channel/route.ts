// app/api/patient/[id]/channel/route.ts
//
// Where staff messages to this patient go, for the chart's badge (docs/features/patient-portal/
// contract.md → Staff side): `{channel, mode, doorbell, portalLastSeenAt}`, plus the ids of
// messages the patient sent on Telegram while on the portal (`sentOnTelegram`). Staff session or
// Bearer, and the chart rule: a chart the caller can't open answers 404, like a missing patient.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { isValidUuid } from "@/lib/validation";
import { denyUnlessChartAccess } from "@/lib/patient/chartAccessDb";
import { readStaffChannel } from "@/lib/portal/channel";
import { errorSummary } from "@/lib/errorSummary";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await props.params;
  if (!isValidUuid(id)) return NextResponse.json({ error: "Invalid patient ID format" }, { status: 400 });
  const denied = await denyUnlessChartAccess(session, id);
  if (denied) return denied;
  try {
    return NextResponse.json(await readStaffChannel(id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[patient][channel][GET]", errorSummary(error));
    return NextResponse.json({ error: "Could not read where messages go." }, { status: 500 });
  }
}
