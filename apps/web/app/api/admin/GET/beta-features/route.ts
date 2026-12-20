// app/api/admin/GET/beta-features/route.ts
//
// The beta features and their switches, for the Beta features admin section (anesthesia plan,
// D21). Admins only.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import type { BetaFeaturesResponse } from "@firstline/shared/beta-features";
import { listBetaFeatures } from "@/lib/betaFeatures";
import { errorSummary } from "@/lib/errorSummary";
import { requireAdmin } from "@/lib/org/http";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  try {
    return NextResponse.json({ features: await listBetaFeatures() } satisfies BetaFeaturesResponse);
  } catch (error) {
    console.error("[admin][beta-features][GET]", errorSummary(error));
    return NextResponse.json({ message: "Could not load the beta features." }, { status: 500 });
  }
}
