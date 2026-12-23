// app/api/admin/POST/privacy-settings/route.ts
//
// Save the admin Privacy Settings. Only the settings sent are changed; the answer is the
// whole set as stored.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { validatePrivacySettings, type PrivacySettingsResponse } from "@firstline/shared/org";
import { privacySettingsOf, updateOrgProfile } from "@/lib/org/profile";
import { requireAdmin } from "@/lib/org/http";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const body = await request.json().catch(() => null);
  const { patch, errors } = validatePrivacySettings(body);
  if (Object.keys(errors).length > 0) {
    return NextResponse.json({ message: "Check the highlighted settings.", errors }, { status: 400 });
  }
  try {
    const profile = await updateOrgProfile(patch, session.userId);
    console.info("[admin][privacy-settings] changed", Object.keys(patch).join(","), "by", session.userId);
    const answer: PrivacySettingsResponse = { settings: privacySettingsOf(profile) };
    return NextResponse.json(answer);
  } catch (error) {
    console.error("[admin][privacy-settings][POST]", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ message: "Could not save the privacy settings." }, { status: 500 });
  }
}
