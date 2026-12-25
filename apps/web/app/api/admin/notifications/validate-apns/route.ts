// apps/web/app/api/admin/notifications/validate-apns/route.ts
// "Can this server send iPhone push?", for an admin. The iPhone app's device registration
// screen shows the answer (status, errors, warnings). Push goes through Firstline's push
// gateway, so this asks the gateway (lib/push/status.ts).
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { pushGatewayConfig } from "@/lib/push/config";
import { checkGateway, type GatewayCheck } from "@/lib/push/status";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session || !session.isAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const config = await pushGatewayConfig();
  const errors: string[] = [];
  let check: GatewayCheck | null = null;

  if (!config.enabled) {
    errors.push("iPhone push is off. Turn it on under Notifications → iPhone Push.");
  } else if (!config.key) {
    errors.push(
      config.storedKeyUnreadable
        ? "The stored push gateway key can't be read (TOTP_ENCRYPTION_KEY changed). Register again."
        : "This server has no push gateway key yet. Register it under Notifications → iPhone Push.",
    );
  } else {
    try {
      check = await checkGateway(config);
    } catch {
      check = null;
    }
    if (!check || (!check.keyAccepted && check.appleKey === null)) {
      errors.push("The push gateway can't be reached, or refused this server's key.");
    } else if (!check.keyAccepted) {
      errors.push("The push gateway refused this server's key.");
    } else if (check.appleKey === false) {
      errors.push("The push gateway has no Apple key.");
    }
  }

  const healthy = errors.length === 0;
  return NextResponse.json({
    status: healthy ? "healthy" : "unhealthy",
    push_gateway: {
      enabled: config.enabled,
      enabled_by: config.enabledBy,
      has_key: !!config.key,
      key_source: config.keySource,
      key_accepted: check?.keyAccepted ?? false,
      apple_key: check?.appleKey ?? null,
    },
    diagnostics: { errors, warnings: [] as string[] },
    timestamp: new Date().toISOString(),
    summary: {
      total_errors: errors.length,
      total_warnings: 0,
      can_send_notifications: healthy,
    },
  });
}
