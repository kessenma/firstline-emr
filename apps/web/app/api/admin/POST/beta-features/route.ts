// app/api/admin/POST/beta-features/route.ts
//
// Switch one beta feature on or off for the whole organization (anesthesia plan, D21). Admins
// only. The change is recorded with who made it and when.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { validateSetBetaFeature, type BetaFeaturesResponse } from "@firstline/shared/beta-features";
import { setBetaFeature } from "@/lib/betaFeatures";
import { errorSummary } from "@/lib/errorSummary";
import { requireAdmin } from "@/lib/org/http";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const parsed = validateSetBetaFeature(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ message: parsed.error }, { status: 400 });
  try {
    const features = await setBetaFeature(parsed.value.key, parsed.value.enabled, session.userId);
    return NextResponse.json({ features } satisfies BetaFeaturesResponse);
  } catch (error) {
    console.error("[admin][beta-features][POST]", errorSummary(error));
    return NextResponse.json({ message: "Could not switch the feature." }, { status: 500 });
  }
}
