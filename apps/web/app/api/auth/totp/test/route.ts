// apps/web/app/api/auth/totp/test/route.ts
// "Test Authenticator" on the profile (web and phone): checks a code against
// the signed-in account's authenticator. Only for the account of the session
// (web cookie or Bearer token); an `email` in the body from older clients is
// ignored. Wrong codes count on the account's one limit on tries
// (lib/signInLimits.ts), so the test can't be used to guess codes, and a code
// that worked is used up, as at sign-in.
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { activeAuthenticatorOf } from "@/lib/authenticatorSetup";
import {
  authenticatorCodeAccepted,
  noteSignIn,
  startSignInTry,
  tooManyTriesMessage,
} from "@/lib/signInLimits";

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

    const attempt = await startSignInTry({ account: session.userId });
    if (!attempt.allowed) {
      return NextResponse.json(
        { error: tooManyTriesMessage(attempt, "codes") },
        { status: 429 },
      );
    }

    const isValid = await authenticatorCodeAccepted(session.userId, credential, code);
    await noteSignIn(attempt, isValid ? "success" : "failure", {
      path: "account",
      factor: "authenticator",
    });

    return NextResponse.json({ valid: isValid });
  } catch (error) {
    console.error("TOTP test error:", error);
    return NextResponse.json(
      { error: "Failed to test TOTP code" },
      { status: 500 },
    );
  }
}
