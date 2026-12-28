// apps/web/lib/secondStepToken.ts
// The 5-minute token that proves a sign-in's second step: a passkey, an
// authenticator code (after the password), an approval in the staff Telegram
// bot (after the password) or a recovery code (after the password,
// /api/auth/2fa/recovery). Web sign-in (lib/auth.ts), phone sign-in
// (/api/auth/mobile-login and its verify-2fa step) and admin sign-in
// (/api/oidc/interaction) accept it as `passkeyToken`.
//
// Only tokens minted by those three steps count: they name their method in
// `authMethod`. Other short-lived tokens signed with the same secret (the
// "password was right, second step needed" token, challenge tokens) are
// refused, so they can't stand in for the second step.
//
// Each proof finishes one sign-in: the step that accepts it marks it used
// (useSecondStepProofOnce in lib/signInLimits.ts), so the same token is
// refused the next time.
import jwt from "jsonwebtoken";

export const SECOND_STEP_METHODS = ["passkey", "totp", "telegram", "recovery"] as const;
export type SecondStepMethod = (typeof SECOND_STEP_METHODS)[number];

/** How long a second-step token is accepted after it was issued. */
export const SECOND_STEP_TOKEN_MAX_AGE_SECONDS = 300;

export interface SecondStepProof {
  userId: string;
  email: string;
  authMethod: SecondStepMethod;
  /** `iat`, in seconds. The proof is accepted once (useSecondStepProofOnce). */
  issuedAt: number;
}

export function readSecondStepToken(
  token: unknown,
  options: { secret: string; now?: Date },
): SecondStepProof | null {
  if (typeof token !== "string" || !token || token.length > 4000) return null;
  if (!options.secret) return null;
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);

  let decoded: unknown;
  try {
    decoded = jwt.verify(token, options.secret, {
      algorithms: ["HS256"],
      clockTimestamp: nowSeconds,
    });
  } catch {
    return null;
  }
  if (!decoded || typeof decoded !== "object") return null;
  const claims = decoded as Record<string, unknown>;

  if (claims.purpose !== undefined) return null;
  if (
    typeof claims.authMethod !== "string" ||
    !(SECOND_STEP_METHODS as readonly string[]).includes(claims.authMethod)
  ) {
    return null;
  }
  if (typeof claims.userId !== "string" || !claims.userId) return null;
  if (typeof claims.email !== "string" || !claims.email) return null;
  if (
    typeof claims.iat !== "number" ||
    nowSeconds - claims.iat > SECOND_STEP_TOKEN_MAX_AGE_SECONDS
  ) {
    return null;
  }

  return {
    userId: claims.userId,
    email: claims.email,
    authMethod: claims.authMethod as SecondStepMethod,
    issuedAt: claims.iat,
  };
}
