// app/api/auth/mobile-login/route.ts

import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/db/connection";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { APP_TOO_OLD_BODY, APP_TOO_OLD_STATUS, appIsTooOld } from "@/lib/dataShape";
import { FeatureFlags } from "@/lib/featureFlags";
import { mobileSessionBody } from "@/lib/mobileSession";
import { telegramSignInAvailable } from "@/lib/confirmations/signIn";
import { readSecondStepToken } from "@/lib/secondStepToken";
import { passwordSignInSecondStep } from "@/lib/signInSecondStep";
import { personSpecialtiesExtra } from "@/lib/specialties/read";
import { TEST_ACCOUNT_GATE, testAccountEnded } from "@/lib/testAccounts/gate";

// JWT_SECRET is not base64-encoded
const JWT_SECRET = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";

export async function POST(request: NextRequest) {
  try {
    const { email, password, passkeyToken, dataShape } = await request.json();

    // An app whose data shape is older than this server's is told so before
    // anything else (lib/dataShape.ts). No app is while the server's number is 1.
    if (appIsTooOld(dataShape)) {
      return NextResponse.json(APP_TOO_OLD_BODY, { status: APP_TOO_OLD_STATUS });
    }

    if (!email || (!password && !passkeyToken)) {
      return NextResponse.json(
        { success: false, error: "Email and password (or passkey) are required" },
        { status: 400 },
      );
    }

    console.log("📱 [Mobile Auth] Sign-in attempt");

    // Find user by email (case-insensitive)
    const user = await db.query.users.findFirst({
      where: eq(users.email, email.toLowerCase()),
      with: {
        admin: true,
        settings: true,
        testAccount: TEST_ACCOUNT_GATE,
      },
      extras: personSpecialtiesExtra(),
    });

    // A temporary test account past its time is answered like an account that isn't there.
    if (!user || testAccountEnded(user)) {
      console.log("❌ [Mobile Auth] Sign-in refused");
      return NextResponse.json(
        { success: false, error: "Invalid email or password" },
        { status: 401 },
      );
    }

    // Note: We allow unapproved users to login so they can access the WaitingRoom
    // and set up push notifications. The mobile app will route them appropriately.
    if (!user.authorized) {
      console.log("⏳ [Mobile Auth] Account not yet approved (waiting room)");
    }

    // Passkey authentication path
    if (passkeyToken) {
      // A finished second step (passkey, authenticator code or Telegram
      // approval) for this account, issued in the last 5 minutes.
      const proof = readSecondStepToken(passkeyToken, { secret: JWT_SECRET });
      if (
        !proof ||
        proof.userId !== user.id ||
        proof.email.toLowerCase() !== email.toLowerCase()
      ) {
        console.log("❌ [Mobile Auth] Second-step token refused");
        return NextResponse.json(
          { success: false, error: "Invalid passkey authentication" },
          { status: 401 },
        );
      }

      console.log("✅ [Mobile Auth] Second step accepted:", proof.authMethod);
    }
    // Password authentication path
    else if (password) {
      if (!user.password) {
        console.log("❌ [Mobile Auth] Account has no password");
        return NextResponse.json(
          {
            success: false,
            error: "Please login with Google or reset your password",
          },
          { status: 401 },
        );
      }

      // Verify password
      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) {
        console.log("❌ [Mobile Auth] Sign-in refused");
        return NextResponse.json(
          { success: false, error: "Invalid email or password" },
          { status: 401 },
        );
      }
    }

    // Second step for password sign-ins (passkey sign-ins already are one).
    // An account with an authenticator app is always asked; other second steps
    // follow REQUIRE_2FA_LOGIN (lib/signInSecondStep.ts).
    if (password && !passkeyToken) {
      const step = await passwordSignInSecondStep(user, {
        secret: JWT_SECRET,
        telegram: telegramSignInAvailable,
        gracePeriodDays: FeatureFlags.TWO_FA_GRACE_PERIOD_DAYS,
      });
      if (step.kind === "ask") {
        console.log("🔐 [Mobile Auth] Second step required");
        return NextResponse.json({
          success: false,
          requires2FA: true,
          loginToken: step.loginToken,
          methods: step.methods,
        });
      }
      if (step.kind === "setup-required") {
        return NextResponse.json({
          success: false,
          requires2FASetup: true,
          error: "Two-factor authentication setup is required to continue.",
        });
      }
    }

    // Update last login
    await db
      .update(users)
      .set({ lastLogin: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    console.log("✅ [Mobile Auth] Sign-in finished");

    return NextResponse.json(mobileSessionBody(user));
  } catch (error) {
    console.error("❌ [Mobile Auth] Error during login:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "An error occurred during login",
      },
      { status: 500 },
    );
  }
}
