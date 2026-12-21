// apps/web/lib/authenticatorRemoval.ts
// Removing the authenticator app from one's own account (DELETE /api/auth/totp).
//
// - Only the signed-in account itself (web cookie or Bearer token), and only
//   with a current code from that authenticator or the account's password.
// - When the server requires the second sign-in step (REQUIRE_2FA_LOGIN,
//   lib/signInSecondStep.ts), the last second step can't be removed: the
//   account must keep a passkey or Telegram sign-in approval.

export const REMOVE_AUTHENTICATOR_PROOF_NEEDED =
  "Enter a code from your authenticator app or your password.";
export const NO_AUTHENTICATOR_TO_REMOVE = "No authenticator app is set up for this account.";
export const WRONG_REMOVAL_CODE =
  "That code is not right. Check your authenticator app and try again.";
export const WRONG_REMOVAL_PASSWORD = "Your password is not right.";
export const REMOVAL_TOO_MANY_CODES = "Too many wrong codes. Wait 15 minutes, then try again.";
export const NO_PASSWORD_FOR_REMOVAL =
  "This account has no password. Confirm with a code from your authenticator app.";
export const LAST_SECOND_STEP =
  "Your organization requires two-step sign-in. Add a passkey before removing your authenticator app.";

/** How the person confirmed the removal, from the request body. */
export type RemovalProof =
  | { kind: "code"; code: string }
  | { kind: "password"; password: string }
  | { kind: "missing" };

/** A code wins over a password when both are sent. */
export function removalProofFrom(body: unknown): RemovalProof {
  const { code, password } = (body && typeof body === "object" ? body : {}) as {
    code?: unknown;
    password?: unknown;
  };
  if (typeof code === "string" && code.replace(/\s/g, "")) {
    return { kind: "code", code: code.replace(/\s/g, "") };
  }
  if (typeof password === "string" && password) return { kind: "password", password };
  return { kind: "missing" };
}

/**
 * Why the authenticator can't be removed, or null when it can.
 *
 * @param enforced the server requires the second sign-in step.
 * @param others the second steps the account keeps after the removal.
 */
export function authenticatorRemovalProblem(input: {
  enforced: boolean;
  others: { hasPasskey: boolean; hasTelegram: boolean };
}): string | null {
  if (!input.enforced) return null;
  return input.others.hasPasskey || input.others.hasTelegram ? null : LAST_SECOND_STEP;
}
