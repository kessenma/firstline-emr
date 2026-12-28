// apps/web/app/api/auth/verify/totp/route.ts
// TOTP check for the Verify-Auth tool. Proves TOTP_ENCRYPTION_KEY on this server
// matches the one the secret was encrypted with (a decrypt failure => key
// mismatch, distinct from a wrong code). Creates NO session/token and does not
// mutate the credential — it only reports whether 2FA survived the migration.
//
// Administrators only (403 otherwise). Wrong codes count on the account's own
// limit on tries (lib/signInLimits.ts), the one every sign-in uses: an account
// that is waiting is waiting here too, and tries here count the same. A code
// that worked is used up, as at sign-in.
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { db } from "@/db/connection";
import { totpCredentials, users } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { totpCodeStep } from "@/lib/totp";
import {
  noteSignIn,
  startSignInTry,
  tooManyTriesMessage,
  useAuthenticatorStepOnce,
} from "@/lib/signInLimits";

export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;

  try {
    const { email, code } = (await request.json()) as {
      email?: string;
      code?: string;
    };

    if (!email || !code) {
      return NextResponse.json(
        { ok: false, error: "Email and code are required" },
        { status: 400 },
      );
    }

    const user = await db.query.users.findFirst({
      where: eq(users.email, email.toLowerCase().trim()),
    });
    if (!user) {
      return NextResponse.json(
        { ok: false, error: "No account found with this email" },
        { status: 404 },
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
        { ok: false, error: "This account has no active 2FA (TOTP) configured." },
        { status: 400 },
      );
    }

    const attempt = await startSignInTry({ account: user.id });
    if (!attempt.allowed) {
      return NextResponse.json(
        { ok: false, error: tooManyTriesMessage(attempt, "codes") },
        { status: 429 },
      );
    }

    let step: number | null;
    try {
      step = totpCodeStep(
        credential.encryptedSecret,
        credential.encryptionIv,
        credential.encryptionTag,
        code,
      );
    } catch {
      // decryptSecret throws when TOTP_ENCRYPTION_KEY is wrong/missing: not a
      // guess, so the try is given back.
      await noteSignIn(attempt, "not-checked", { path: "admin-tool", factor: "authenticator" });
      return NextResponse.json({
        ok: false,
        keyMismatch: true,
        error:
          "The stored 2FA secret could not be decrypted — TOTP_ENCRYPTION_KEY does not match this server.",
      });
    }
    const isValid = step !== null && (await useAuthenticatorStepOnce(user.id, step));

    if (!isValid) {
      await noteSignIn(attempt, "failure", { path: "admin-tool", factor: "authenticator" });
      return NextResponse.json({
        ok: false,
        error: "Code did not validate. The secret decrypted, but the code is wrong or expired.",
      });
    }

    await noteSignIn(attempt, "success", { path: "admin-tool", factor: "authenticator" });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("TOTP verify-test error:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to verify TOTP code" },
      { status: 500 },
    );
  }
}
