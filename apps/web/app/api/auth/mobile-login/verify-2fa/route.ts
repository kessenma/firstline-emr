// apps/web/app/api/auth/mobile-login/verify-2fa/route.ts
// Completes mobile login after 2FA verification (TOTP code, passkey token or
// recovery code: a backup code or an administrator's temporary code)
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db/connection";
import { users, totpCredentials } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { APP_TOO_OLD_BODY, APP_TOO_OLD_STATUS, appIsTooOld } from "@/lib/dataShape";
import { phoneSessionNotStarted, startPhoneSession } from "@/lib/mobileSession";
import { readSecondStepToken } from "@/lib/secondStepToken";
import { redeemRecoveryCode } from "@/lib/recoveryCodes";
import type { RecoveryCodeSignIn } from "@firstline/shared/2fa";
import {
  type SignInTry,
  authenticatorCodeAccepted,
  noteSignIn,
  signInAddress,
  startSignInTry,
  tooManyTriesMessage,
  uncountedTry,
  useSecondStepProofOnce,
} from "@/lib/signInLimits";
import { personSpecialtiesExtra } from "@/lib/specialties/read";
import { TEST_ACCOUNT_GATE, testAccountEnded } from "@/lib/testAccounts/gate";

const JWT_SECRET = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { loginToken, totpCode, passkeyToken, recoveryCode } = body as {
      loginToken: string;
      totpCode?: string;
      passkeyToken?: string;
      recoveryCode?: string;
    };

    // As in mobile-login: an app that is too old for this server is told so first.
    if (appIsTooOld((body as { dataShape?: unknown }).dataShape)) {
      return NextResponse.json(APP_TOO_OLD_BODY, { status: APP_TOO_OLD_STATUS });
    }

    if (!loginToken) {
      return NextResponse.json(
        { success: false, error: "Login token is required" },
        { status: 400 },
      );
    }

    if (!totpCode && !passkeyToken && !recoveryCode) {
      return NextResponse.json(
        { success: false, error: "An authenticator code, passkey or recovery code is required" },
        { status: 400 },
      );
    }

    // Verify login token (password was right, second step pending)
    let loginData: { userId?: unknown; purpose?: unknown };
    try {
      loginData = jwt.verify(loginToken, JWT_SECRET, {
        algorithms: ["HS256"],
      }) as typeof loginData;
    } catch {
      return NextResponse.json(
        { success: false, error: "Login session expired. Please sign in again." },
        { status: 401 },
      );
    }

    if (loginData.purpose !== "2fa_login" || typeof loginData.userId !== "string") {
      return NextResponse.json(
        { success: false, error: "Invalid login session" },
        { status: 401 },
      );
    }

    // Load user
    const user = await db.query.users.findFirst({
      where: eq(users.id, loginData.userId),
      with: { admin: true, settings: true, testAccount: TEST_ACCOUNT_GATE },
      extras: personSpecialtiesExtra(),
    });

    // A temporary test account past its time is answered like an account that isn't there.
    if (!user || testAccountEnded(user)) {
      return NextResponse.json(
        { success: false, error: "User not found" },
        { status: 404 },
      );
    }

    // Verify 2FA factor. Wrong codes count on the account's one limit on
    // tries (lib/signInLimits.ts); each authenticator code and proof works once.
    let recovery: RecoveryCodeSignIn | null = null;
    let attempt: SignInTry;
    const address = signInAddress(request.headers);
    if (recoveryCode && !totpCode && !passkeyToken) {
      attempt = await startSignInTry({ account: user.id, address });
      if (!attempt.allowed) {
        return NextResponse.json(
          { success: false, error: tooManyTriesMessage(attempt, "codes") },
          { status: 429 },
        );
      }
      recovery = await redeemRecoveryCode(user.id, String(recoveryCode));
      if (!recovery) {
        await noteSignIn(attempt, "failure", { path: "phone", factor: "recovery-code" });
        return NextResponse.json(
          {
            success: false,
            error: "That code didn't work. Check it, or ask an administrator for a new one.",
          },
          { status: 400 },
        );
      }
      await noteSignIn(attempt, "success", { path: "phone", factor: "recovery-code" });
    } else if (totpCode) {
      const credential = await db.query.totpCredentials.findFirst({
        where: and(
          eq(totpCredentials.userId, user.id),
          eq(totpCredentials.isActive, true),
          eq(totpCredentials.isVerified, true),
        ),
      });

      if (!credential) {
        return NextResponse.json(
          { success: false, error: "No TOTP authenticator configured" },
          { status: 400 },
        );
      }

      attempt = await startSignInTry({ account: user.id, address });
      if (!attempt.allowed) {
        return NextResponse.json(
          { success: false, error: tooManyTriesMessage(attempt, "codes") },
          { status: 429 },
        );
      }

      const isValid = await authenticatorCodeAccepted(user.id, credential, String(totpCode));

      if (!isValid) {
        await noteSignIn(attempt, "failure", { path: "phone", factor: "authenticator" });
        return NextResponse.json(
          { success: false, error: "Invalid code. Please try again." },
          { status: 400 },
        );
      }
      await noteSignIn(attempt, "success", { path: "phone", factor: "authenticator" });

      // Update last used
      await db
        .update(totpCredentials)
        .set({ lastUsedAt: new Date(), updatedAt: new Date() })
        .where(eq(totpCredentials.id, credential.id));
    } else {
      // A passkey or Telegram approval finished for this account in the last
      // 5 minutes (same check as mobile-login's passkey path), used once.
      attempt = uncountedTry(user.id);
      const proof = readSecondStepToken(passkeyToken, { secret: JWT_SECRET });
      if (
        !proof ||
        proof.userId !== user.id ||
        !(await useSecondStepProofOnce(String(passkeyToken), proof))
      ) {
        await noteSignIn(attempt, "failure", { path: "phone", factor: "passkey-or-proof" });
        return NextResponse.json(
          { success: false, error: "Invalid passkey token" },
          { status: 401 },
        );
      }
      await noteSignIn(attempt, "success", { path: "phone", factor: "passkey-or-proof" });
    }

    // 2FA verified — issue tokens (same as mobile-login success path)
    await db
      .update(users)
      .set({ lastLogin: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    // Same body as a sign-in without a second step (lib/mobileSession.ts),
    // plus what a recovery code sign-in needs to tell the person.
    const signedIn = await startPhoneSession(user, request, {
      dataShape: (body as { dataShape?: unknown }).dataShape,
    });
    if (!signedIn) return phoneSessionNotStarted();
    return NextResponse.json(recovery ? { ...signedIn, recovery } : signedIn);
  } catch (error) {
    console.error("❌ [Mobile Auth] 2FA verify error:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "An error occurred during 2FA verification",
      },
      { status: 500 },
    );
  }
}
