// app/api/patient/[id]/note-shares/route.ts
//
// GET: what the chart's notes show about sharing with the patient (patient portal Phase 14,
// lib/portal/noteShares.ts): whether Share is offered (`refusal` null) and the shares in force,
// by note id, with who shared, when, and whether the note changed since. Staff session or
// Bearer, and the chart rule: a chart the caller can't open answers 404, like a missing patient.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { isValidUuid } from "@/lib/validation";
import { denyUnlessChartAccess } from "@/lib/patient/chartAccessDb";
import { readStaffNoteShares } from "@/lib/portal/noteShares";
import { errorSummary } from "@/lib/errorSummary";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await props.params;
  if (!isValidUuid(id)) return NextResponse.json({ error: "Invalid patient ID format" }, { status: 400 });
  const denied = await denyUnlessChartAccess(session, id);
  if (denied) return denied;
  try {
    return NextResponse.json(await readStaffNoteShares(id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[patient][note-shares][GET]", errorSummary(error));
    return NextResponse.json({ error: "Could not read which notes are shared." }, { status: 500 });
  }
}
