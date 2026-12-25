// apps/web/app/api/staff-bot/internal/confirm/route.ts
// Called by the telegram-bots container when someone taps a confirmation button.
// Body: { telegramUserId, data }. Returns { answer, editText }.
import { NextRequest, NextResponse } from "next/server";
import { validateApiKey } from "@/utils/telegram/validateApiKey";
import { decideFromTelegram } from "@/lib/confirmations/signIn";
import { staffBotErrorResponse } from "../../_shared";

export async function POST(request: NextRequest) {
  if (!validateApiKey(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  if (!body || !Number.isSafeInteger(body.telegramUserId) || typeof body.data !== "string") {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  try {
    return NextResponse.json(
      await decideFromTelegram({ data: body.data, telegramUserId: body.telegramUserId }),
    );
  } catch (error) {
    return staffBotErrorResponse(error, "internal/confirm");
  }
}
