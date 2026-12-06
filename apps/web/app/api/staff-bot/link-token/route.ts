// apps/web/app/api/staff-bot/link-token/route.ts
// Start connecting Telegram: a one-time t.me link and an 8-digit code.
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { createLinkToken } from "@/lib/staff-bot/linking";
import { staffBotErrorResponse, unauthorized } from "../_shared";

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) return unauthorized();
  try {
    return NextResponse.json(await createLinkToken(session.userId));
  } catch (error) {
    return staffBotErrorResponse(error, "link-token");
  }
}
