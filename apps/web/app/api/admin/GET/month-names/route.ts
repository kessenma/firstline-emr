// app/api/admin/GET/month-names/route.ts
//
// Which month names each form's date field shows by default (open-prs board PR-Q20;
// @firstline/shared/patient-utils monthNames.ts), every form with the defaults filled in.
// Admins only, like the other organisation settings. Forms read the same setting from the
// public profile (`monthNames`), without this route.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import type { MonthNamesResponse } from "@firstline/shared/patient-utils";
import { getOrgProfile, invalidateOrgProfile } from "@/lib/org/profile";
import { requireAdmin } from "@/lib/org/http";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  invalidateOrgProfile();
  const profile = await getOrgProfile();
  const body: MonthNamesResponse = { settings: profile.monthNames };
  return NextResponse.json(body);
}
