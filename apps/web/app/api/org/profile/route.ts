// app/api/org/profile/route.ts
//
// Public: the organization's name, contact details, logo URLs, colors and the
// current staff document versions. No session, so the login screen, patient
// pages and the iPhone app (before sign-in) can show the organization.
// Any origin may read it (firstline.care's invite page shows the name and logo,
// docs/features/app-invite-links-plan.md); no cookies are involved.
//
// On a demo server only, a visitor's own session (cookie or Bearer) gets the profile narrowed by
// their answer to "Surgical missions or telehealth?" (org-modules D14, lib/demo/visitorSetup.ts):
// that answer is kept private (no shared cache). Every other server, and every caller without a
// visitor's session, gets the same answer as before.

export const dynamic = "force-dynamic";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicOrgProfile } from "@/lib/org";
import { demoViewerOf } from "@/lib/demo/visitorSetup";

export async function GET(request: NextRequest) {
  const viewer = await demoViewerOf(request);
  const profile = await getPublicOrgProfile(viewer);
  return NextResponse.json(profile, {
    headers: {
      "Cache-Control": viewer?.demoSpace ? "private, no-store" : "public, max-age=60",
      "Access-Control-Allow-Origin": "*",
      ...(viewer?.demoSpace ? { Vary: "Cookie, Authorization" } : {}),
    },
  });
}
