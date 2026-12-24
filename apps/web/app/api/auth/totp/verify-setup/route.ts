// apps/web/app/api/auth/totp/verify-setup/route.ts
// Checks the first code of a new authenticator app (signup, the setup page
// after sign-in, the profile) and stores it for an existing account.
//
// Body: `{ code, setupToken, registrationToken? }`. The account comes from the
// signed setup token (/api/auth/totp/setup), never from the body. Storing it
// needs that account's own session (web cookie or Bearer token) or the
// second-step setup token while the account has no authenticator
// (lib/authenticatorSetup.ts). While an administrator's temporary code waits
// for the account (lib/recoveryCodes.ts), only its own session counts. An
// email without an account (signup) gets the checked secret back for the
// signup request; nothing is stored here.
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { verifyTotpCodeWithRawSecret, verifyTotpCode } from "@/lib/totp";
import { db } from "@/db/connection";
import { totpCredentials, userProfileLogs, users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { readSecondStepSetupToken, secondStepSetupSecret } from "@/lib/secondStepSetup";
import {
  SIGN_IN_FIRST_FOR_AUTHENTICATOR,
  accountIdForEmail,
  authenticatorSetupAccess,
  hasActiveAuthenticator,
  readAuthenticatorSetupToken,
} from "@/lib/authenticatorSetup";
import { loadRecoveryFacts } from "@/lib/recoveryCodes";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { code, setupToken, registrationToken, userId } = (body ?? {}) as {
      code?: unknown;
      setupToken?: unknown;
      registrationToken?: unknown;
      userId?: unknown;
    };

    if (typeof code !== "string" || code.length !== 6) {
      return NextResponse.json(
        { error: "A 6-digit code is required" },
        { status: 400 },
      );
    }

    const secret = secondStepSetupSecret();

    if (setupToken) {
      const claims = readAuthenticatorSetupToken(setupToken, secret);
      if (!claims) {
        return NextResponse.json(
          { error: "Setup token expired. Please start TOTP setup again." },
          { status: 400 },
        );
      }

      // Check the code against the secret before anything is stored
      if (!verifyTotpCodeWithRawSecret(claims.rawSecret, code)) {
        return NextResponse.json(
          { error: "Invalid code. Please try again." },
          { status: 400 },
        );
      }

      // The account fixed when setup started. Tokens from before it was
      // carried name only an email: the account holding it, if any.
      let targetUserId = claims.userId;
      if (targetUserId) {
        const account = await db.query.users.findFirst({
          where: eq(users.id, targetUserId),
          columns: { id: true },
        });
        if (!account) {
          return NextResponse.json({ error: "User not found" }, { status: 404 });
        }
      } else if (claims.email) {
        targetUserId = await accountIdForEmail(claims.email);
      }

      if (!targetUserId) {
        // Signup: the account doesn't exist yet. The form sends this with the
        // signup request, which stores it with the new account.
        return NextResponse.json({
          verified: true,
          totpCredentialData: {
            encryptedSecret: claims.encryptedSecret,
            encryptionIv: claims.encryptionIv,
            encryptionTag: claims.encryptionTag,
          },
        });
      }

      const session = await verifySessionFromRequest(request, { allowPending: true });
      const access = await authenticatorSetupAccess({
        targetUserId,
        sessionUserId: session?.userId ?? null,
        tokenUserId: readSecondStepSetupToken(registrationToken, secret),
        hasActiveAuthenticator,
      });
      if (access.kind === "refused") {
        return NextResponse.json({ error: access.error }, { status: access.status });
      }
      if (access.kind !== "account") {
        return NextResponse.json({ error: "Sign in first" }, { status: 401 });
      }
      // An administrator reset this account's second step and its temporary
      // code has not been used yet: the person signs in with that code first,
      // and a setup token handed out earlier does not count.
      if (
        access.via === "setup-token" &&
        (await loadRecoveryFacts(access.userId)).hasPendingReset
      ) {
        return NextResponse.json({ error: SIGN_IN_FIRST_FOR_AUTHENTICATOR }, { status: 403 });
      }

      const replaced = await hasActiveAuthenticator(access.userId);

      // One authenticator per account: the new one replaces any earlier one
      await db
        .update(totpCredentials)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(totpCredentials.userId, access.userId));

      await db.insert(totpCredentials).values({
        userId: access.userId,
        encryptedSecret: claims.encryptedSecret,
        encryptionIv: claims.encryptionIv,
        encryptionTag: claims.encryptionTag,
        isActive: true,
        isVerified: true,
      });

      await db.insert(userProfileLogs).values({
        userId: access.userId,
        changedBy: access.userId,
        changes: [
          {
            field: "authenticator",
            oldValue: replaced ? "set up" : null,
            newValue: replaced ? "replaced" : "set up",
          },
        ],
        isAdminAction: false,
      });

      return NextResponse.json({ verified: true });
    }

    // Older profile clients: confirm a stored, not yet verified authenticator.
    // Only for the signed-in account itself.
    if (userId) {
      const session = await verifySessionFromRequest(request, { allowPending: true });
      if (!session) {
        return NextResponse.json({ error: "Sign in first" }, { status: 401 });
      }
      if (session.userId !== userId) {
        return NextResponse.json(
          { error: "You can only set up an authenticator app for your own account." },
          { status: 403 },
        );
      }

      const pending = await db.query.totpCredentials.findFirst({
        where: and(
          eq(totpCredentials.userId, session.userId),
          eq(totpCredentials.isActive, true),
          eq(totpCredentials.isVerified, false),
        ),
      });

      if (!pending) {
        return NextResponse.json(
          { error: "No pending TOTP setup found. Please start setup again." },
          { status: 400 },
        );
      }

      const isValid = verifyTotpCode(
        pending.encryptedSecret,
        pending.encryptionIv,
        pending.encryptionTag,
        code,
      );

      if (!isValid) {
        return NextResponse.json(
          { error: "Invalid code. Please try again." },
          { status: 400 },
        );
      }

      await db
        .update(totpCredentials)
        .set({ isVerified: true, updatedAt: new Date() })
        .where(eq(totpCredentials.id, pending.id));

      return NextResponse.json({ verified: true });
    }

    return NextResponse.json(
      { error: "Either setupToken or userId is required" },
      { status: 400 },
    );
  } catch (error) {
    console.error("TOTP verify-setup error:", error);
    return NextResponse.json(
      { error: "Failed to verify TOTP code" },
      { status: 500 },
    );
  }
}
