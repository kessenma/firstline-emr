// app/api/user/agreements/route.ts
//
// GET: staff documents the signed-in user must agree to again (after an admin
// published one with "staff must agree again").
// POST: record that the user agreed. Body: { staff_terms?: versionId|null,
// staff_privacy?: versionId|null, platform?: "web"|"ios"|"android" }.
// Pending accounts may call it too (they agree during signup).

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import {
  getPendingStaffAgreements,
  recordStaffAgreements,
  type AgreementPlatform,
} from "@/lib/org/legal";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ pending: await getPendingStaffAgreements(session.userId) });
  } catch (error) {
    console.error("[user][agreements][GET]", error);
    return NextResponse.json({ pending: [] });
  }
}

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ message: "Expected JSON." }, { status: 400 });
  const platform: AgreementPlatform =
    body.platform === "ios" || body.platform === "android" ? body.platform : "web";
  const shown: { staff_terms?: string | null; staff_privacy?: string | null } = {};
  for (const kind of ["staff_terms", "staff_privacy"] as const) {
    if (!(kind in body)) continue;
    const v = body[kind];
    shown[kind] = typeof v === "string" ? v : null;
  }
  try {
    const recorded = await recordStaffAgreements(session.userId, shown, platform);
    return NextResponse.json({ ok: true, recorded });
  } catch (error) {
    console.error("[user][agreements][POST]", error);
    return NextResponse.json({ message: "Could not record your agreement." }, { status: 500 });
  }
}
