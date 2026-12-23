// apps/web/app/api/portal-bot/link/route.ts
//
// POST {chatId}: the bot asks for a sign-in link (/portal, /start portal, "Open my portal").
// Answers {reply: BotReply}: the link on a URL button, or "The portal isn't used for your care
// right now." Caller: the notifications server with the service key (validateApiKey); reads no
// session of any kind (portalCallerChecks.test.ts).

import { NextResponse, type NextRequest } from "next/server";
import type { BotLinkAnswer } from "@firstline/shared/patient-portal";
import { validateApiKey } from "@/utils/telegram/validateApiKey";
import { errorSummary } from "@/lib/errorSummary";
import { answerLinkRequest } from "@/lib/portal/bot/link";
import { isChatId } from "@/lib/portal/session/tokens";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!validateApiKey(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { chatId?: unknown } | null;
  if (!isChatId(body?.chatId)) return NextResponse.json({ error: "chatId is required" }, { status: 400 });
  try {
    const answer: BotLinkAnswer = { reply: await answerLinkRequest(body.chatId) };
    return NextResponse.json(answer);
  } catch (error) {
    console.error("[portal-bot link] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not answer" }, { status: 500 });
  }
}
