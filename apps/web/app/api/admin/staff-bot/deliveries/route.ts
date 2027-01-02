// apps/web/app/api/admin/staff-bot/deliveries/route.ts
// Admin: the last 30 days of Telegram deliveries (no message text).
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { getDeliveryLog } from "@/lib/staff-bot/admin";

export const dynamic = "force-dynamic";

const STATUSES = ["pending", "sending", "sent", "failed", "dropped"];
const UUID = /^[0-9a-f-]{36}$/;

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;

  const p = request.nextUrl.searchParams;
  const status = p.get("status") ?? undefined;
  const userId = p.get("userId") ?? undefined;
  if (status && !STATUSES.includes(status)) {
    return NextResponse.json({ error: "Unknown status" }, { status: 400 });
  }
  if (userId && !UUID.test(userId)) {
    return NextResponse.json({ error: "Invalid user" }, { status: 400 });
  }
  const limit = Number(p.get("limit") ?? 100) || 100;
  return NextResponse.json({ deliveries: await getDeliveryLog({ status, userId, limit }) });
}
