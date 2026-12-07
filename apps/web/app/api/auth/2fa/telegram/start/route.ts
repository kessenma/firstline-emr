// apps/web/app/api/auth/2fa/telegram/start/route.ts
// Second sign-in step: send an approval request to the person's Telegram.
// Body: { loginToken, platform: "web" | "ios" | "android" }.
// Returns the number to show on the sign-in screen.
import { NextRequest, NextResponse } from "next/server";
import { userFromLoginToken } from "@/lib/confirmations/loginToken";
import { ConfirmationError, startSignInConfirmation } from "@/lib/confirmations/signIn";
import { toSignInPlatform } from "@/lib/confirmations/rules";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const user = await userFromLoginToken(body?.loginToken);
  if (!user) {
    return NextResponse.json({ error: "Sign-in expired. Please sign in again." }, { status: 401 });
  }
  try {
    const started = await startSignInConfirmation({
      userId: user.id,
      loginToken: body.loginToken,
      platform: toSignInPlatform(body?.platform),
    });
    return NextResponse.json(started);
  } catch (error) {
    if (error instanceof ConfirmationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[2fa/telegram/start]", error);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
