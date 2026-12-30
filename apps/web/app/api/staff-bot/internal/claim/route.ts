// apps/web/app/api/staff-bot/internal/claim/route.ts
// Called by the telegram-bots container when someone presses Start with a link
// token or sends an 8-digit code. Returns the text the bot should reply with.
import { NextRequest, NextResponse } from "next/server";
import { validateApiKey } from "@/utils/telegram/validateApiKey";
import { claimLinkToken } from "@/lib/staff-bot/linking";
import { staffBotErrorResponse } from "../../_shared";

export async function POST(request: NextRequest) {
  if (!validateApiKey(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const ok =
    body &&
    (typeof body.token === "string" || typeof body.code === "string") &&
    Number.isSafeInteger(body.telegramUserId) &&
    Number.isSafeInteger(body.chatId) &&
    Number.isSafeInteger(body.botId);
  if (!ok) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  try {
    const reply = await claimLinkToken({
      token: typeof body.token === "string" ? body.token.slice(0, 64) : undefined,
      code: typeof body.code === "string" ? body.code.slice(0, 8) : undefined,
      telegramUserId: body.telegramUserId,
      chatId: body.chatId,
      telegramUsername: body.telegramUsername,
      telegramFirstName: body.telegramFirstName,
      botId: body.botId,
    });
    return NextResponse.json({ reply });
  } catch (error) {
    return staffBotErrorResponse(error, "internal/claim");
  }
}
