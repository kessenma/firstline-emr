// apps/web/app/api/auth/2fa/telegram/status/route.ts
// Polled by the sign-in screen. Body: { loginToken, confirmationId }.
// On approval it returns a short-lived token, once: the web signs in with it
// (NextAuth credentials, passkeyToken) and the app sends it to
// /api/auth/mobile-login/verify-2fa.
import { NextRequest, NextResponse } from "next/server";
import { userFromLoginToken } from "@/lib/confirmations/loginToken";
import { ConfirmationError, signInConfirmationStatus } from "@/lib/confirmations/signIn";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const user = await userFromLoginToken(body?.loginToken);
  if (!user) {
    return NextResponse.json({ error: "Sign-in expired. Please sign in again." }, { status: 401 });
  }
  if (typeof body?.confirmationId !== "string" || !UUID.test(body.confirmationId)) {
    return NextResponse.json({ error: "Unknown sign-in request." }, { status: 404 });
  }
  try {
    const result = await signInConfirmationStatus({
      confirmationId: body.confirmationId,
      loginToken: body.loginToken,
      user,
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ConfirmationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[2fa/telegram/status]", error);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
