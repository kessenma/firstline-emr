// apps/web/app/api/auth/totp/setup/route.ts
// Starts authenticator app setup: a new secret, its QR code and a signed setup
// token for /api/auth/totp/verify-setup.
//
// Body: `{ email?, registrationToken? }`. An existing account (the one holding
// `email`, otherwise the signed-in one) needs its own session (web cookie or
// Bearer token) or the second-step setup token handed out after signup or a
// password sign-in (lib/authenticatorSetup.ts). An email without an account
// (signup) gets a secret that is only stored with the new account.
import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { eq } from "drizzle-orm";
import { db } from "@/db/connection";
import { users } from "@/db/schema";
import { generateTotpSecret } from "@/lib/totp";
import { verifySessionFromRequest } from "@/lib/dal";
import { readSecondStepSetupToken, secondStepSetupSecret } from "@/lib/secondStepSetup";
import {
  accountIdForEmail,
  authenticatorSetupAccess,
  hasActiveAuthenticator,
  signAuthenticatorSetupToken,
} from "@/lib/authenticatorSetup";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { email, registrationToken } = (body ?? {}) as {
      email?: unknown;
      registrationToken?: unknown;
    };
    if (email !== undefined && email !== null && typeof email !== "string") {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    const secret = secondStepSetupSecret();
    const session = await verifySessionFromRequest(request, { allowPending: true });
    const tokenUserId = readSecondStepSetupToken(registrationToken, secret);
    const normalizedEmail = (typeof email === "string" ? email : "").trim().toLowerCase();

    // The account this request is about: the one holding the email, otherwise
    // the signed-in one (or the one the setup token names).
    const targetUserId = normalizedEmail
      ? await accountIdForEmail(normalizedEmail)
      : (session?.userId ?? tokenUserId);
    if (!normalizedEmail && !targetUserId) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    const access = await authenticatorSetupAccess({
      targetUserId,
      sessionUserId: session?.userId ?? null,
      tokenUserId,
      hasActiveAuthenticator,
    });
    if (access.kind === "refused") {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    let label = normalizedEmail;
    let userId: string | null = null;
    if (access.kind === "account") {
      const account = await db.query.users.findFirst({
        where: eq(users.id, access.userId),
        columns: { id: true, email: true },
      });
      if (!account) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      label = account.email;
      userId = account.id;
    }

    const { secret: rawSecret, otpauthUri, encrypted } = generateTotpSecret(label);

    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
      width: 256,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    });

    // Stateless: the encrypted secret and the account travel to verify-setup
    // in this signed token.
    const setupToken = signAuthenticatorSetupToken(
      {
        encryptedSecret: encrypted.encrypted,
        encryptionIv: encrypted.iv,
        encryptionTag: encrypted.tag,
        rawSecret,
        email: label,
        userId,
      },
      secret,
    );

    return NextResponse.json({
      qrCodeDataUrl,
      manualEntryKey: rawSecret, // Base32 key for manual entry in authenticator app
      setupToken,
    });
  } catch (error) {
    console.error("TOTP setup error:", error);
    return NextResponse.json(
      { error: "Failed to generate TOTP setup" },
      { status: 500 },
    );
  }
}
