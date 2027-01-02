// apps/web/app/api/whats-new/route.ts
//
// GET: whether the side menu's What's new row shows its dot for the signed-in person
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W6). Reads only; the seen set
// is written through PATCH /api/user-settings/{id} by the /whats-new page.
export const dynamic = "force-dynamic";
import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { whatsNewDotFor } from "@/lib/whatsNew/server";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ dot: await whatsNewDotFor(session) });
  } catch (error) {
    console.error("What's new dot:", error instanceof Error ? error.message : "failed");
    return NextResponse.json({ dot: false });
  }
}
