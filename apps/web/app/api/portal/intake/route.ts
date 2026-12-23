// apps/web/app/api/portal/intake/route.ts
//
// POST: the address of the signed-in patient's intake form (contract → Patient portal API,
// Phase 7): {url}, the existing form's own page. Reuses the valid token of the patient's chat
// or makes one, as the bot's `/url` command does. 403 for a write from another origin, 401
// without a live session.

import { NextResponse, type NextRequest } from "next/server";
import { errorSummary } from "@/lib/errorSummary";
import { portalIntakeUrl } from "@/lib/portal/documents";
import type { PortalIntakeAnswer } from "@/lib/portal/documentsRules";
import { requirePortalSession } from "@/lib/portal/session/read";
import { refuseForeignOrigin } from "@/lib/portal/session/requestChecks";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const answer: PortalIntakeAnswer = { url: await portalIntakeUrl(auth.session) };
    return NextResponse.json(answer, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[portal intake] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not open the form" }, { status: 500 });
  }
}
