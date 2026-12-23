// apps/web/app/api/portal-bot/tick/route.ts
//
// POST {} → {state, sent, waiting, nextInMs} (docs/features/patient-portal/contract.md → Bot ↔
// web): one tick of the portal notices (lib/portal/notices/tick.ts), knocked by the
// notifications server about every 15 s or after `nextInMs`. Caller: the notifications server
// with the service key (validateApiKey); reads no session of any kind. The answer and the log
// carry counts only. On a demo server the sender contacts nobody (callTelegramBotApi), and a
// tick doesn't count as a demo change (POSTS_THAT_ONLY_READ in lib/demo/resetPlan.ts).

import { NextResponse, type NextRequest } from "next/server";
import { validateApiKey } from "@/utils/telegram/validateApiKey";
import { errorSummary } from "@/lib/errorSummary";
import { runPortalTick } from "@/lib/portal/notices/tick";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!validateApiKey(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await runPortalTick(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[portal-bot tick] failed:", errorSummary(error));
    return NextResponse.json({ error: "Tick failed" }, { status: 500 });
  }
}
