// app/api/admin/GET/privacy-settings/route.ts
//
// The admin Privacy Settings section: push detail, screenshot blocking on phones and
// whether care-team leads may delete patients (@firstline/shared/org privacySettings.ts).

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import type { PrivacySettingsResponse } from "@firstline/shared/org";
import { getOrgProfile, invalidateOrgProfile, privacySettingsOf } from "@/lib/org/profile";
import { requireAdmin } from "@/lib/org/http";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  invalidateOrgProfile();
  const profile = await getOrgProfile();
  const body: PrivacySettingsResponse = { settings: privacySettingsOf(profile) };
  return NextResponse.json(body);
}
