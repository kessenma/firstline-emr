// apps/web/app/api/notifications/gorush-health/route.ts
// Kept for the iPhone app's Admin → Notifications → Push status tab (apps/mobile
// PushMonitorPanel), which builds already in people's hands read under this name. Gorush is
// gone from this server: push goes through Firstline's push gateway, so this answers the
// gateway's state in the shape the phone reads ({ status, service, error }). The web's own
// screen is the iPhone Push card (/api/admin/push-gateway).
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { pushGatewayConfig } from "@/lib/push/config";
import { cachedGatewayCheck } from "@/lib/push/status";

export const dynamic = "force-dynamic";

const SERVICE = "push-gateway";

export async function GET(request: Request) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;

  const config = await pushGatewayConfig();
  if (!config.enabled) {
    return NextResponse.json({
      status: "Off",
      service: SERVICE,
      error: "iPhone push is off. Turn it on under Notifications → iPhone Push on the web.",
    });
  }
  if (!config.key) {
    return NextResponse.json(
      { status: "unhealthy", service: SERVICE, error: "This server isn't registered with the push gateway yet." },
      { status: 503 },
    );
  }
  let error: string | null = null;
  try {
    const check = await cachedGatewayCheck(config);
    if (!check.keyAccepted && check.appleKey === null) error = "The push gateway can't be reached.";
    else if (!check.keyAccepted) error = "The push gateway refused this server's key.";
    else if (check.appleKey === false) error = "The push gateway has no Apple key.";
  } catch {
    error = "The push gateway can't be reached.";
  }
  return error
    ? NextResponse.json({ status: "unhealthy", service: SERVICE, error }, { status: 503 })
    : NextResponse.json({ status: "healthy", service: SERVICE });
}
