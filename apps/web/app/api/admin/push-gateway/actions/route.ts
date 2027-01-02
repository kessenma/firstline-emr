// apps/web/app/api/admin/push-gateway/actions/route.ts
// Admin: the Push card's buttons. POST {action: "register" | "check" | "rotate"}.
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { runPushAdminAction } from "@/lib/push/admin";
import { PUSH_ADMIN_ACTIONS, type PushAdminAction } from "@/lib/push/adminTypes";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;

  const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
  const action = body?.action;
  if (typeof action !== "string" || !PUSH_ADMIN_ACTIONS.includes(action as PushAdminAction)) {
    return NextResponse.json({ error: `action must be one of: ${PUSH_ADMIN_ACTIONS.join(", ")}` }, { status: 400 });
  }
  const result = await runPushAdminAction(action as PushAdminAction);
  console.log(`[push] admin action ${action} by ${session.userId}: ${result.ok ? "ok" : "failed"}`);
  return NextResponse.json(result);
}
