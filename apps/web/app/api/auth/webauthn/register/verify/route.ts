// apps/web/app/api/auth/webauthn/register/verify/route.ts
import { NextRequest, NextResponse } from "next/server";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/types";
import { cookies } from "next/headers";
import { db } from "@/db/connection";
import { passkeyCredentials, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { verifySessionFromRequest } from "@/lib/dal";
import {
  OWN_ACCOUNT_ONLY,
  passkeyRegistrationSecret,
  readRegistrationChallenge,
  registrationAccess,
  SIGN_IN_TO_ADD_PASSKEY,
} from "@/lib/passkeyRegistration";
import { readSecondStepSetupToken } from "@/lib/secondStepSetup";
import {
  REGISTRATION_COOKIE,
  activePasskeysOf,
  clearRegistrationCookies,
} from "@/lib/webauthnRegistration";

// WebAuthn Relying Party configuration
const rpID = process.env.WEBAUTHN_RP_ID || "localhost";
const webOrigin = process.env.WEBAUTHN_ORIGIN || process.env.NEXTAUTH_URL || "http://localhost:3000";
// Mobile origins: Android uses android:apk-key-hash format, iOS uses https domain with associated domains
const androidOrigin = process.env.WEBAUTHN_ANDROID_ORIGIN;

/**
 * Check a new passkey and store it.
 *
 * The account comes only from the challenge the options step signed (browser
 * cookie, or `challengeToken` from the phone); a `userId` in the body must
 * match it. Storing on an existing account needs the same proof as the options
 * step: that account's session or its registration token
 * (lib/passkeyRegistration.ts). A temporary id (email without an account)
 * returns the checked credential for the signup form and stores nothing.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { credential, userId, deviceName, challengeToken, registrationToken } = (body ?? {}) as {
      credential?: RegistrationResponseJSON;
      userId?: unknown;
      deviceName?: string;
      challengeToken?: string; // For mobile clients that can't use cookies
      registrationToken?: string; // Handed out after signup
    };

    if (!credential) {
      return NextResponse.json(
        { error: "Credential is required" },
        { status: 400 }
      );
    }

    const secret = passkeyRegistrationSecret();

    // The signed challenge: the browser's cookie first, then the phone's token
    const cookieStore = await cookies();
    const fromCookie = cookieStore.get(REGISTRATION_COOKIE)?.value;
    const stored =
      readRegistrationChallenge(fromCookie, secret) ??
      readRegistrationChallenge(challengeToken, secret);

    if (!stored) {
      return NextResponse.json(
        { error: "Challenge expired or not found. Please try again." },
        { status: 400 }
      );
    }

    // The body never chooses the account
    if (userId !== undefined && userId !== null && userId !== stored.userId) {
      return NextResponse.json({ error: OWN_ACCOUNT_ONLY }, { status: 403 });
    }

    // Is the challenge's account a real one? (A temporary id never is.)
    const existingUser = await db.query.users.findFirst({
      where: eq(users.id, stored.userId),
      columns: { id: true },
    });

    if (existingUser) {
      const session = await verifySessionFromRequest(request);
      const access = await registrationAccess({
        targetUserId: existingUser.id,
        sessionUserId: session?.userId ?? null,
        tokenUserId: readSecondStepSetupToken(registrationToken, secret),
        hasActivePasskey: async (id) => (await activePasskeysOf(id)).length > 0,
      });
      if (access.kind === "refused") {
        return NextResponse.json({ error: access.error }, { status: access.status });
      }
      if (access.kind !== "account") {
        return NextResponse.json({ error: SIGN_IN_TO_ADD_PASSKEY }, { status: 401 });
      }
    } else if (!stored.newAccount) {
      // The account was removed after the options step
      return NextResponse.json(
        { error: "User not found. Please try again." },
        { status: 404 }
      );
    }

    // Support multiple origins: web origin + optional Android/iOS origins
    const expectedOrigins: string[] = [webOrigin];
    if (androidOrigin) {
      expectedOrigins.push(androidOrigin);
    }

    // Verify the registration response
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: credential,
        expectedChallenge: stored.challenge,
        expectedOrigin: expectedOrigins,
        expectedRPID: rpID,
        requireUserVerification: true,
      });
    } catch (verifyError: any) {
      console.error("WebAuthn verification error:", verifyError);
      console.error("Expected origins:", expectedOrigins);
      return NextResponse.json(
        { error: verifyError.message || "Verification failed" },
        { status: 400 }
      );
    }

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json(
        { error: "Verification failed" },
        { status: 400 }
      );
    }

    const {
      credential: verifiedCredential,
      credentialDeviceType,
      credentialBackedUp,
      aaguid,
    } = verification.registrationInfo;

    // For signup flow, the user doesn't exist yet
    // In this case, we return the credential data to be stored after user creation
    if (!existingUser) {
      clearRegistrationCookies(cookieStore);

      // Return credential data for later storage (during signup completion)
      return NextResponse.json({
        verified: true,
        pendingCredential: {
          credentialId: verifiedCredential.id,
          publicKey: Buffer.from(verifiedCredential.publicKey).toString("base64url"),
          counter: verifiedCredential.counter,
          credentialDeviceType,
          credentialBackedUp,
          transports: credential.response.transports || [],
          deviceName: deviceName || "Primary Device",
          aaguid,
        },
        email: stored.email,
        tempUserId: stored.userId,
      });
    }

    // User exists and proved it - store the credential
    await db.insert(passkeyCredentials).values({
      userId: existingUser.id,
      credentialId: verifiedCredential.id,
      publicKey: Buffer.from(verifiedCredential.publicKey).toString("base64url"),
      counter: verifiedCredential.counter,
      credentialDeviceType,
      credentialBackedUp,
      transports: credential.response.transports || [],
      deviceName: deviceName || "My Device",
      aaguid,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    clearRegistrationCookies(cookieStore);

    return NextResponse.json({
      verified: true,
      message: "Passkey registered successfully",
    });
  } catch (error) {
    console.error("WebAuthn registration verify error:", error);
    return NextResponse.json(
      { error: "Failed to verify registration" },
      { status: 500 }
    );
  }
}
