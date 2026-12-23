// apps/web/app/api/portal-bot/callback/route.ts
//
// POST {chatId, fromId, data, messageId}: a tap on a `pp:` button, relayed by the bot. Answers
// {answer, editText?, reply?}. Phase 2: the pairing question's Yes / No (lib/portal/bot/
// callback.ts); other taps get an empty answer. Caller: the notifications server with the service
// key; reads no session of any kind.

import { NextResponse, type NextRequest } from "next/server";
import { validateApiKey } from "@/utils/telegram/validateApiKey";
import { errorSummary } from "@/lib/errorSummary";
import { answerCallback } from "@/lib/portal/bot/callback";
import { isChatId } from "@/lib/portal/session/tokens";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!validateApiKey(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as
    | { chatId?: unknown; fromId?: unknown; data?: unknown; messageId?: unknown }
    | null;
  if (!isChatId(body?.chatId) || !isChatId(body.fromId) || typeof body.data !== "string") {
    return NextResponse.json({ error: "chatId, fromId and data are required" }, { status: 400 });
  }
  try {
    return NextResponse.json(await answerCallback({ chatId: body.chatId, fromId: body.fromId, data: body.data }));
  } catch (error) {
    console.error("[portal-bot callback] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not answer" }, { status: 500 });
  }
}
