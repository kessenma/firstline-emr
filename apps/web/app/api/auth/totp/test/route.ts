// apps/web/app/api/auth/totp/test/route.ts
// "Test Authenticator" on the profile (web and phone): checks a code against
// the signed-in account's authenticator. Only for the account of the session
// (web cookie or Bearer token); an `email` in the body from older clients is
// ignored. Wrong codes count towards the same limit as sign-in codes, so the
// test can't be used to guess codes.
import { NextRequest, NextResponse } from "next/server";
import { verifyTotpCode } from "@/lib/totp";
import { verifySessionFromRequest } from "@/lib/dal";
import { activeAuthenticatorOf } from "@/lib/authenticatorSetup";
import { clearTotpFailures, recordTotpFailure, totpAttemptsBlocked } from "@/lib/totpAttempts";

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) {
    return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  }

  try {
    const { code } = ((await request.json().catch(() => null)) ?? {}) as { code?: unknown };

    if (typeof code !== "string" || !code) {
      return NextResponse.json({ error: "A code is required" }, { status: 400 });
    }

    const credential = await activeAuthenticatorOf(session.userId);
    if (!credential) {
      return NextResponse.json(
        { error: "No TOTP authenticator configured" },
        { status: 400 },
      );
    }

    if (totpAttemptsBlocked(session.userId)) {
      return NextResponse.json(
        { error: "Too many wrong codes. Wait 15 minutes, then try again." },
        { status: 429 },
      );
    }

    const isValid = verifyTotpCode(
      credential.encryptedSecret,
      credential.encryptionIv,
      credential.encryptionTag,
      code,
    );

    if (isValid) clearTotpFailures(session.userId);
    else recordTotpFailure(session.userId);

    return NextResponse.json({ valid: isValid });
  } catch (error) {
    console.error("TOTP test error:", error);
    return NextResponse.json(
      { error: "Failed to test TOTP code" },
      { status: 500 },
    );
  }
}
