// app/api/auth/mobile-login/route.ts

import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/db/connection";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { APP_TOO_OLD_BODY, APP_TOO_OLD_STATUS, appIsTooOld } from "@/lib/dataShape";
import { FeatureFlags } from "@/lib/featureFlags";
import { phoneSessionNotStarted, startPhoneSession } from "@/lib/mobileSession";
import { telegramSignInAvailable } from "@/lib/confirmations/signIn";
import { readSecondStepToken } from "@/lib/secondStepToken";
import {
  type SignInTry,
  noteSignIn,
  signInAddress,
  startSignInTry,
  uncountedTry,
  useSecondStepProofOnce,
} from "@/lib/signInLimits";
import { passwordSignInSecondStep } from "@/lib/signInSecondStep";
import { WRONG_EMAIL_OR_PASSWORD, checkPasswordWithoutAccount } from "@/lib/signInAnswers";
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
    const address = signInAddress(request.headers);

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

    // Until the password (or second-step proof) is right, the answer and the
    // work are the same for every address (lib/signInAnswers.ts). A temporary
    // test account past its time is answered like an address with no account.
    if (!user || testAccountEnded(user)) {
      console.log("❌ [Mobile Auth] Sign-in refused");
      if (passkeyToken) {
        await noteSignIn(uncountedTry(null), "failure", { path: "phone", factor: "passkey-or-proof" });
        return NextResponse.json(
          { success: false, error: "Invalid passkey authentication" },
          { status: 401 },
        );
      }
      const attempt = address ? await startSignInTry({ address }) : uncountedTry(null);
      await checkPasswordWithoutAccount(password);
      await noteSignIn(attempt, "failure", { path: "phone", factor: "password" });
      return NextResponse.json(
        { success: false, error: WRONG_EMAIL_OR_PASSWORD },
        { status: 401 },
      );
    }

    // Note: We allow unapproved users to login so they can access the WaitingRoom
    // and set up push notifications. The mobile app will route them appropriately.
    if (!user.authorized) {
      console.log("⏳ [Mobile Auth] Account not yet approved (waiting room)");
    }

    // Every try ends in noteSignIn (lib/signInLimits.ts).
    let attempt: SignInTry;

    // Passkey authentication path
    if (passkeyToken) {
      // A finished second step (passkey, authenticator code or Telegram
      // approval) for this account, issued in the last 5 minutes, used once.
      attempt = uncountedTry(user.id);
      const proof = readSecondStepToken(passkeyToken, { secret: JWT_SECRET });
      if (
        !proof ||
        proof.userId !== user.id ||
        proof.email.toLowerCase() !== email.toLowerCase() ||
        !(await useSecondStepProofOnce(passkeyToken, proof))
      ) {
        console.log("❌ [Mobile Auth] Second-step token refused");
        await noteSignIn(attempt, "failure", { path: "phone", factor: "passkey-or-proof" });
        return NextResponse.json(
          { success: false, error: "Invalid passkey authentication" },
          { status: 401 },
        );
      }

      console.log("✅ [Mobile Auth] Second step accepted:", proof.authMethod);
    }
    // Password authentication path
    else {
      // An account without a password: the answer and the work of a wrong
      // password, counted on the account.
      if (!user.password) {
        console.log("❌ [Mobile Auth] Sign-in refused");
        attempt = await startSignInTry({ account: user.id, address });
        await checkPasswordWithoutAccount(password);
        await noteSignIn(attempt, "failure", { path: "phone", factor: "password" });
        return NextResponse.json(
          { success: false, error: WRONG_EMAIL_OR_PASSWORD },
          { status: 401 },
        );
      }

      // Verify password. While the account waits after too many wrong tries,
      // the answer is the one for a wrong password, after the same work.
      attempt = await startSignInTry({ account: user.id, address });
      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid || !attempt.allowed) {
        console.log("❌ [Mobile Auth] Sign-in refused");
        await noteSignIn(attempt, "failure", { path: "phone", factor: "password" });
        return NextResponse.json(
          { success: false, error: WRONG_EMAIL_OR_PASSWORD },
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
        await noteSignIn(attempt, "next-step", { path: "phone", factor: "password" });
        return NextResponse.json({
          success: false,
          requires2FA: true,
          loginToken: step.loginToken,
          methods: step.methods,
        });
      }
      if (step.kind === "setup-required") {
        await noteSignIn(attempt, "next-step", { path: "phone", factor: "password" });
        return NextResponse.json({
          success: false,
          requires2FASetup: true,
          error: "Two-factor authentication setup is required to continue.",
        });
      }
    }

    await noteSignIn(attempt, "success", {
      path: "phone",
      factor: passkeyToken ? "passkey-or-proof" : "password",
    });

    // Update last login
    await db
      .update(users)
      .set({ lastLogin: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    console.log("✅ [Mobile Auth] Sign-in finished");

    const signedIn = await startPhoneSession(user, request, { dataShape });
    if (!signedIn) return phoneSessionNotStarted();
    return NextResponse.json(signedIn);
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
