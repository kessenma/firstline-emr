// apps/web/app/api/auth/mobile-login/verify-2fa/route.ts
// Completes mobile login after 2FA verification (TOTP code, passkey token or
// recovery code: a backup code or an administrator's temporary code)
import { NextRequest, NextResponse } from "next/server";
import { verifyTotpCode } from "@/lib/totp";
import { db } from "@/db/connection";
import { users, totpCredentials } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { APP_TOO_OLD_BODY, APP_TOO_OLD_STATUS, appIsTooOld } from "@/lib/dataShape";
import { mobileSessionBody } from "@/lib/mobileSession";
import { readSecondStepToken } from "@/lib/secondStepToken";
import { redeemRecoveryCode } from "@/lib/recoveryCodes";
import type { RecoveryCodeSignIn } from "@firstline/shared/2fa";
import {
  TOTP_TOO_MANY_ATTEMPTS_MESSAGE,
  clearTotpFailures,
  recordTotpFailure,
  totpAttemptsBlocked,
} from "@/lib/totpAttempts";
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

    // Verify 2FA factor
    let recovery: RecoveryCodeSignIn | null = null;
    if (recoveryCode && !totpCode && !passkeyToken) {
      // Same count as wrong authenticator codes.
      if (totpAttemptsBlocked(user.id)) {
        return NextResponse.json(
          { success: false, error: TOTP_TOO_MANY_ATTEMPTS_MESSAGE },
          { status: 429 },
        );
      }
      recovery = await redeemRecoveryCode(user.id, String(recoveryCode));
      if (!recovery) {
        recordTotpFailure(user.id);
        return NextResponse.json(
          {
            success: false,
            error: "That code didn't work. Check it, or ask an administrator for a new one.",
          },
          { status: 400 },
        );
      }
      clearTotpFailures(user.id);
    } else if (totpCode) {
      if (totpAttemptsBlocked(user.id)) {
        return NextResponse.json(
          { success: false, error: TOTP_TOO_MANY_ATTEMPTS_MESSAGE },
          { status: 429 },
        );
      }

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

      const isValid = verifyTotpCode(
        credential.encryptedSecret,
        credential.encryptionIv,
        credential.encryptionTag,
        String(totpCode),
      );

      if (!isValid) {
        recordTotpFailure(user.id);
        return NextResponse.json(
          { success: false, error: "Invalid code. Please try again." },
          { status: 400 },
        );
      }
      clearTotpFailures(user.id);

      // Update last used
      await db
        .update(totpCredentials)
        .set({ lastUsedAt: new Date(), updatedAt: new Date() })
        .where(eq(totpCredentials.id, credential.id));
    } else if (passkeyToken) {
      // A passkey or Telegram approval finished for this account in the last
      // 5 minutes (same check as mobile-login's passkey path).
      const proof = readSecondStepToken(passkeyToken, { secret: JWT_SECRET });
      if (!proof || proof.userId !== user.id) {
        return NextResponse.json(
          { success: false, error: "Invalid passkey token" },
          { status: 401 },
        );
      }
    }

    // 2FA verified — issue tokens (same as mobile-login success path)
    await db
      .update(users)
      .set({ lastLogin: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    // Same body as a sign-in without a second step (lib/mobileSession.ts),
    // plus what a recovery code sign-in needs to tell the person.
    return NextResponse.json(
      recovery ? { ...mobileSessionBody(user), recovery } : mobileSessionBody(user),
    );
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
