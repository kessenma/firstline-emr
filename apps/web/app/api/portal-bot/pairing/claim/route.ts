// apps/web/app/api/portal-bot/pairing/claim/route.ts
//
// POST {chatId, code}: the bot hands over a text that looks like a sign-in code, before it tries
// link codes (D23). Answers {matched, reply?} (lib/portal/bot/pairing.ts has the rules). Caller:
// the notifications server with the service key; reads no session of any kind.

import { NextResponse, type NextRequest } from "next/server";
import { validateApiKey } from "@/utils/telegram/validateApiKey";
import { errorSummary } from "@/lib/errorSummary";
import { answerPairingClaim } from "@/lib/portal/bot/pairing";
import { isChatId } from "@/lib/portal/session/tokens";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!validateApiKey(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { chatId?: unknown; code?: unknown } | null;
  if (!isChatId(body?.chatId) || typeof body.code !== "string") {
    return NextResponse.json({ error: "chatId and code are required" }, { status: 400 });
  }
  try {
    return NextResponse.json(await answerPairingClaim(body.chatId, body.code));
  } catch (error) {
    console.error("[portal-bot pairing claim] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not answer" }, { status: 500 });
  }
}
