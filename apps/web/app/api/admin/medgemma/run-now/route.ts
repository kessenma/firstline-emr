// apps/web/app/api/admin/medgemma/run-now/route.ts
// Admin: Run now. Asks for a batch at once; the batch runner (lib/medgemma/runner.ts) takes the
// request and runs it in the background, so this answers right away.
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { requestRunNow } from "@/lib/medgemma/runNow";
import { errorSummary } from "@/lib/errorSummary";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  try {
    const answer = await requestRunNow();
    if (!answer.ok) return NextResponse.json({ error: answer.message }, { status: 409 });
    console.log(`[medgemma] run now asked by ${session.userId}`);
    return NextResponse.json({ message: answer.message }, { status: 202 });
  } catch (error) {
    console.error("[medgemma] run now:", errorSummary(error));
    return NextResponse.json({ error: "Could not start a batch" }, { status: 500 });
  }
}
