// apps/web/app/api/auth/webauthn/register/options/route.ts
import { NextRequest, NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { cookies } from "next/headers";
import { db } from "@/db/connection";
import { users, passkeyCredentials } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { BRAND_NAME } from "@firstline/shared/constants";
import { verifySessionFromRequest } from "@/lib/dal";
import {
  passkeyRegistrationSecret,
  registrationAccess,
  signRegistrationChallenge,
} from "@/lib/passkeyRegistration";
import { readSecondStepSetupToken } from "@/lib/secondStepSetup";
import {
  REGISTRATION_COOKIE,
  activePasskeysOf,
  clearOldRegistrationCookies,
} from "@/lib/webauthnRegistration";

// WebAuthn Relying Party configuration
const rpName = process.env.WEBAUTHN_RP_NAME || BRAND_NAME;
const rpID = process.env.WEBAUTHN_RP_ID || "localhost";

/**
 * Registration options for a new passkey.
 *
 * Body: `{ email, userId?, registrationToken? }`. An existing account (named by
 * `userId` or by its email) needs its own session (cookie or Bearer token) or
 * the registration token handed out after signup; the passkey always goes to
 * that account (lib/passkeyRegistration.ts). An email without an account gets
 * a temporary id and nothing is stored later.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { email, userId, registrationToken } = (body ?? {}) as {
      email?: unknown;
      userId?: unknown;
      registrationToken?: unknown;
    };

    if (typeof email !== "string" || !email.trim()) {
      return NextResponse.json(
        { error: "Email is required" },
        { status: 400 }
      );
    }
    if (userId !== undefined && userId !== null && typeof userId !== "string") {
      return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
    }

    // Normalize email
    const normalizedEmail = email.toLowerCase().trim();
    const secret = passkeyRegistrationSecret();

    // The account this request is about: the one it names, otherwise the one
    // holding the email (none for a new signup).
    let targetUserId: string | null = typeof userId === "string" && userId ? userId : null;
    if (!targetUserId) {
      const owner = await db.query.users.findFirst({
        where: eq(users.email, normalizedEmail),
        columns: { id: true },
      });
      targetUserId = owner?.id ?? null;
    }

    const session = targetUserId ? await verifySessionFromRequest(request) : null;
    const access = await registrationAccess({
      targetUserId,
      sessionUserId: session?.userId ?? null,
      tokenUserId: readSecondStepSetupToken(registrationToken, secret),
      hasActivePasskey: async (id) => (await activePasskeysOf(id)).length > 0,
    });

    if (access.kind === "refused") {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    let user: { id: string; email: string; firstName: string; lastName: string } | undefined;
    let userIdToUse: string;
    let userName = normalizedEmail;
    if (access.kind === "account") {
      user = await db.query.users.findFirst({
        where: eq(users.id, access.userId),
        columns: { id: true, email: true, firstName: true, lastName: true },
      });
      if (!user) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      userIdToUse = user.id;
      userName = user.email;
    } else {
      // New user during signup - generate a temporary ID
      // This will be replaced with the real ID after user creation
      userIdToUse = uuidv4();
    }

    // Get existing credentials for this user (for excludeCredentials)
    const existingCredentials = user
      ? await db.query.passkeyCredentials.findMany({
          where: and(
            eq(passkeyCredentials.userId, user.id),
            eq(passkeyCredentials.isActive, true)
          ),
        })
      : [];

    // Generate registration options
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userID: new TextEncoder().encode(userIdToUse),
      userName,
      userDisplayName: user ? `${user.firstName} ${user.lastName}` : normalizedEmail,
      // Don't allow re-registering existing credentials
      excludeCredentials: existingCredentials.map((cred) => ({
        id: cred.credentialId,
        transports: cred.transports as AuthenticatorTransport[] | undefined,
      })),
      authenticatorSelection: {
        // Prefer platform authenticators (Face ID, Touch ID, Windows Hello)
        authenticatorAttachment: "platform",
        // Require user verification (biometric/PIN)
        userVerification: "required",
        // Prefer resident keys for better UX (discoverable credentials)
        residentKey: "preferred",
      },
      // Request attestation for device info (not strictly verified)
      attestationType: "none",
    });

    // The challenge and the account it is for, signed: the browser keeps it
    // in an httpOnly cookie, the phone sends it back as `challengeToken`.
    const challengeToken = signRegistrationChallenge(
      {
        challenge: options.challenge,
        userId: userIdToUse,
        email: userName,
        newAccount: access.kind === "new-email",
      },
      secret,
    );

    const cookieStore = await cookies();
    clearOldRegistrationCookies(cookieStore);
    cookieStore.set(REGISTRATION_COOKIE, challengeToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 300, // 5 minutes
      path: "/",
    });

    return NextResponse.json({ ...options, challengeToken });
  } catch (error) {
    console.error("WebAuthn registration options error:", error);
    return NextResponse.json(
      { error: "Failed to generate registration options" },
      { status: 500 }
    );
  }
}
