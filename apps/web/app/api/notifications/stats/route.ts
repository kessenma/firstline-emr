// apps/web/app/api/notifications/stats/route.ts
// Kept for the iPhone app's Admin → Notifications → Push status tab (apps/mobile
// PushMonitorPanel), which builds already in people's hands read. The counts came from the
// old notifications server; the push gateway keeps none, so this answers zeros, as the old
// route did whenever it couldn't ask (the phone says "All zero when ... can't be asked").
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  return NextResponse.json({
    total_sent: 0,
    ios_sent: 0,
    android_sent: 0,
    failed: 0,
    last_24h: 0,
    last_hour: 0,
  });
}
