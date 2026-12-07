// apps/web/app/api/staff-bot/internal/app-link/route.ts
// Called by the notifications server for /app. Connected staff get this
// server's setup page (/app) as a button; anyone else gets "not connected",
// so the bot doesn't tell strangers which organization runs it.
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staffBotLinks } from "@/db/schema";
import { validateApiKey } from "@/utils/telegram/validateApiKey";
import { staffBotText } from "@firstline/shared/staff-bot";
import { getOrgDisplayName } from "@/lib/staff-bot/settings";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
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
    const [link] = await db
      .select({ status: staffBotLinks.status })
      .from(staffBotLinks)
      .where(eq(staffBotLinks.telegramUserId, body.telegramUserId))
      .limit(1);
    if (!link) return NextResponse.json({ reply: staffBotText.notLinked() });
    const org = await getOrgDisplayName();
    return NextResponse.json({
      reply: staffBotText.appSetup({ org }),
      buttonUrl: `${getServerBaseUrl()}/app`,
      buttonLabel: staffBotText.appSetupButton(),
    });
  } catch (error) {
    return staffBotErrorResponse(error, "internal/app-link");
  }
}
