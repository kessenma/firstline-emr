// apps/web/app/api/staff-bot/confirm/route.ts
// "Is this your Telegram account?" Body: { tokenId, accept }.
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { resolveLinkToken } from "@/lib/staff-bot/linking";
import { staffBotErrorResponse, unauthorized } from "../_shared";

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) return unauthorized();
  const body = await request.json().catch(() => null);
  if (!body || typeof body.tokenId !== "string" || typeof body.accept !== "boolean") {
    return NextResponse.json({ error: "tokenId and accept are required" }, { status: 400 });
  }
  try {
    await resolveLinkToken(session.userId, body.tokenId, body.accept);
    return NextResponse.json({ success: true });
  } catch (error) {
    return staffBotErrorResponse(error, "confirm");
  }
}
