// apps/web/app/api/admin/medgemma/test-prompt/route.ts
// Admin: send one short test prompt to the connected model and show its answer. Nothing is saved.
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { runTestPrompt } from "@/lib/medgemma/admin";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const body = (await request.json().catch(() => null)) as { prompt?: unknown } | null;
  const answer = await runTestPrompt(body?.prompt);
  return NextResponse.json(answer, { status: answer.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
