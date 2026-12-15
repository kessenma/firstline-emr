// app/api/auth/mobile-login/route.ts

import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { db } from "@/db/connection";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { FeatureFlags } from "@/lib/featureFlags";
import { JWT_CONFIG } from "@/lib/jwt-config";
import { signSessionToken } from "@/lib/sessionToken";
import { telegramSignInAvailable } from "@/lib/confirmations/signIn";
import { readSecondStepToken } from "@/lib/secondStepToken";
import { passwordSignInSecondStep } from "@/lib/signInSecondStep";

// JWT_SECRET is not base64-encoded
const JWT_SECRET = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";

export async function POST(request: NextRequest) {
  try {
    const { email, password, passkeyToken } = await request.json();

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
      },
    });

    if (!user) {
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

    // Determine account type
    const accountType =
      user.accountType === "Doctor" ||
      user.accountType === "Triage" ||
      user.accountType === "Evac"
        ? user.accountType
        : "Triage";

    // Create long-lived authentication token (30 days)
    // This token is used for API authentication and stays valid for 30 days
    const authToken = signSessionToken(
      {
        id: user.id,
        email: user.email,
        accountType,
        isAdmin: !!user.admin,
        firstName: user.firstName,
        lastName: user.lastName,
        doctorSpecialty: user.doctorSpecialty || [],
      },
      user.tokenVersion ?? 0,
      JWT_SECRET,
    );

    // Create short-lived PowerSync token (24 hours) - only for authorized users
    // Unapproved users don't need PowerSync access (they're in the WaitingRoom)
    // This token includes all required claims: sub, aud, iss, and custom kid header
    const powerSyncToken = user.authorized
      ? jwt.sign(
          {
            sub: user.id, // PowerSync requires 'sub' claim
            aud: JWT_CONFIG.AUDIENCE, // PowerSync requires 'aud' claim
            user_id: user.id,
            email: user.email,
          },
          JWT_SECRET,
          {
            expiresIn: JWT_CONFIG.POWERSYNC_TOKEN_EXPIRY,
            issuer: JWT_CONFIG.ISSUER, // PowerSync requires 'iss' claim
            header: {
              kid: JWT_CONFIG.KID,
              alg: JWT_CONFIG.ALG,
            },
          },
        )
      : null;

    // Return user data and token
    const responseUser = {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      accountType,
      city: "",
      countries: user.countries || [],
      languages: user.languages || [],
      doctorSpecialty: user.doctorSpecialty || [],
      image: user.image,
      isAdmin: !!user.admin,
      dob: user.dob,
      gender: user.gender,
      userSettingsId: user.settings?.id,
      authorized: !!user.authorized, // Include authorization status for WaitingRoom logic
      approvalDate: user.approvalDate ? user.approvalDate.toISOString() : null,
    };

    return NextResponse.json({
      success: true,
      authToken, // Long-lived token for API authentication (30 days)
      powerSyncToken, // Short-lived token for PowerSync only (24 hours)
      token: authToken, // Backward compatibility - use authToken as main token
      user: responseUser,
    });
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
