// app/api/org/profile/route.ts
//
// Public: the organization's name, contact details, logo URLs, colors and the
// current staff document versions. No session, so the login screen, patient
// pages and the iPhone app (before sign-in) can show the organization.

export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getPublicOrgProfile } from "@/lib/org";

export async function GET() {
  const profile = await getPublicOrgProfile();
  return NextResponse.json(profile, {
    headers: { "Cache-Control": "public, max-age=60" },
  });
}
