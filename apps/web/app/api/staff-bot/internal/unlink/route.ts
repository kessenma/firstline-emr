// apps/web/app/api/staff-bot/internal/unlink/route.ts
// Called by the telegram-bots container for /stop. Returns the bot's reply.
import { NextRequest, NextResponse } from "next/server";
import { validateApiKey } from "@/utils/telegram/validateApiKey";
import { unlinkTelegramUser } from "@/lib/staff-bot/linking";
import { staffBotErrorResponse } from "../../_shared";

export async function POST(request: NextRequest) {
  if (!validateApiKey(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  if (!body || !Number.isSafeInteger(body.telegramUserId)) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  try {
    return NextResponse.json({ reply: await unlinkTelegramUser(body.telegramUserId) });
  } catch (error) {
    return staffBotErrorResponse(error, "internal/unlink");
  }
}
