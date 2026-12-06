// apps/web/app/api/staff-bot/test/route.ts
// Send a test message to the signed-in user's own Telegram.
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { sendTestMessage } from "@/lib/staff-bot/linking";
import { staffBotErrorResponse, unauthorized } from "../_shared";

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) return unauthorized();
  try {
    await sendTestMessage(session.userId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return staffBotErrorResponse(error, "test");
  }
}
