// apps/web/app/api/server-info/route.ts
// What this server can do for the signed-in user's devices, so the app can
// offer the right thing: Apple push where it works, Telegram where it doesn't, and which
// MedGemma buttons to show.
// Pending accounts may ask (the waiting room offers Telegram).
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import {
  effectiveModeNow,
  getStaffBotSettings,
  isStaffBotAvailable,
} from "@/lib/staff-bot/settings";
import { apnsAvailable } from "@/lib/push/status";
import type { MedGemmaServerInfo } from "@firstline/shared/medgemma";
import { medgemmaServerInfo } from "@/lib/medgemma/settings";

export const dynamic = "force-dynamic";

export interface ServerInfo {
  push: {
    /** This server can send Apple push (lib/push/status.ts, apnsAvailable). */
    apns: boolean;
  };
  staffBot: {
    /** Switched on and running: staff can connect Telegram. */
    available: boolean;
    botUsername: string | null;
    /** bot_only means Apple push isn't used for notices at all. */
    mode: "bot_only" | "push_first" | "both" | null;
  };
  /**
   * MedGemma, an optional model (docs/features/medgemma, D3): connected or not, the admin's
   * Hide MedGemma buttons switch, the requests switched on, Suggest now, the next batch.
   */
  medgemma: MedGemmaServerInfo;
}

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const s = await getStaffBotSettings().catch(() => null);
  const info: ServerInfo = {
    push: { apns: await apnsAvailable() },
    staffBot: {
      available: isStaffBotAvailable(s),
      botUsername: s?.botUsername ?? null,
      mode: s?.enabled ? await effectiveModeNow(s) : null,
    },
    medgemma: await medgemmaServerInfo(),
  };
  return NextResponse.json(info);
}
