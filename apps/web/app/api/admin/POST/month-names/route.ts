// app/api/admin/POST/month-names/route.ts
//
// Save which month names a form's date field shows by default (open-prs board PR-Q20). The body
// names only the forms and choices to change: { "patient_intake": { "arabic": "ar-levant" } }.
// Only what differs from the defaults is stored; the answer is every form's setting.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import {
  mergeMonthNames,
  storedMonthNames,
  validateMonthNames,
  type MonthNamesResponse,
} from "@firstline/shared/patient-utils";
import { getOrgProfile, invalidateOrgProfile, updateOrgProfile } from "@/lib/org/profile";
import { requireAdmin } from "@/lib/org/http";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const body = await request.json().catch(() => null);
  const { patch, errors } = validateMonthNames(body);
  if (Object.keys(errors).length > 0) {
    return NextResponse.json({ message: "Check the highlighted settings.", errors }, { status: 400 });
  }
  try {
    // Read fresh, not the 60 s cache: another admin's change must not be undone.
    invalidateOrgProfile();
    const current = (await getOrgProfile()).monthNames;
    const next = mergeMonthNames(current, patch);
    const profile = await updateOrgProfile({ monthNames: storedMonthNames(next) }, session.userId);
    console.info("[admin][month-names] changed", Object.keys(patch).join(","), "by", session.userId);
    const answer: MonthNamesResponse = { settings: profile.monthNames };
    return NextResponse.json(answer);
  } catch (error) {
    console.error("[admin][month-names][POST]", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ message: "Could not save the month names." }, { status: 500 });
  }
}
