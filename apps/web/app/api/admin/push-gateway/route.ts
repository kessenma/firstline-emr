// apps/web/app/api/admin/push-gateway/route.ts
// Admin: the Push card (iPhone push through the push gateway, plan D7). GET its overview;
// PATCH {enabled} switches push on or off (on with no key registers this server). The key is
// never readable or settable here: the card gets a hint only.
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { getPushAdminOverview, setPushEnabled } from "@/lib/push/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  return NextResponse.json(await getPushAdminOverview());
}

export async function PATCH(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "Send {\"enabled\": true} or {\"enabled\": false}." }, { status: 400 });
  }
  const result = await setPushEnabled(body.enabled, session.userId);
  console.log(`[push] switched ${body.enabled ? "on" : "off"} by ${session.userId}`);
  return NextResponse.json(result);
}
