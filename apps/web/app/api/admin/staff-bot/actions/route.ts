// apps/web/app/api/admin/staff-bot/actions/route.ts
// Admin: send a test, disconnect, or remind people to connect.
// Admins can't connect Telegram on someone's behalf; each person does that.
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { runStaffBotAdminAction, type StaffBotAdminAction } from "@/lib/staff-bot/admin";

const ACTIONS: StaffBotAdminAction[] = ["test", "disconnect", "remind"];
const UUID = /^[0-9a-f-]{36}$/;

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;

  const body = (await request.json().catch(() => null)) as
    | { action?: string; userIds?: unknown }
    | null;
  const action = body?.action as StaffBotAdminAction;
  const userIds = Array.isArray(body?.userIds) ? body!.userIds : [];
  if (!ACTIONS.includes(action)) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  if (userIds.length === 0 || !userIds.every((u) => typeof u === "string" && UUID.test(u))) {
    return NextResponse.json({ error: "Choose at least one person" }, { status: 400 });
  }

  const count = await runStaffBotAdminAction(action, userIds as string[]);
  console.log(`[staff-bot] admin ${session.userId} ran ${action} for ${count} of ${userIds.length}`);
  return NextResponse.json({ count });
}
