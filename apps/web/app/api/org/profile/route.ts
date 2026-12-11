// app/api/org/profile/route.ts
//
// Public: the organization's name, contact details, logo URLs, colors and the
// current staff document versions. No session, so the login screen, patient
// pages and the iPhone app (before sign-in) can show the organization.
// Any origin may read it (firstline.care's invite page shows the name and logo,
// docs/features/app-invite-links-plan.md); no cookies are involved.

export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getPublicOrgProfile } from "@/lib/org";

export async function GET() {
  const profile = await getPublicOrgProfile();
  return NextResponse.json(profile, {
    headers: {
      "Cache-Control": "public, max-age=60",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
