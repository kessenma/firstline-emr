// apps/web/app/api/staff-bot/me/route.ts
// The signed-in user's Telegram connection. Pending accounts may use this:
// they can connect from the app's waiting room to hear when they're approved.
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { getMyStaffBot } from "@/lib/staff-bot/linking";
import { staffBotErrorResponse, unauthorized } from "../_shared";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) return unauthorized();
  try {
    return NextResponse.json(await getMyStaffBot(session.userId));
  } catch (error) {
    return staffBotErrorResponse(error, "me");
  }
}
