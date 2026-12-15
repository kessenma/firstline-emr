// apps/web/lib/passwordResetProof.ts
// Forgot-password by emailed code: the new password is accepted only after
// the code was entered. The code step (verify-code) hands out a short-lived
// reset token bound to that code; the reset step (reset-password) needs that
// token, or the code itself.
//
// Phone builds from before the reset token send neither: for them the reset
// step accepts an account whose code was entered on this server in the last
// 15 minutes (kept in memory, like the code attempt limit).
// TODO(2027-03-31): drop `codeEnteredRecently` once phone builds that send
// the reset token are the only ones in use.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import { sessionTokenSecret } from "@/lib/sessionToken";

export const RESET_PROOF_PURPOSE = "password_reset";
const PROOF_TTL_MS = 15 * 60 * 1000;
const MAX_WRONG_CODES = 5;
const WRONG_CODE_WINDOW_MS = 15 * 60 * 1000;

/**
 * The one answer of the code and reset steps for a code that can't be used:
 * wrong, expired, never sent, or an email address with no account. They
 * answer alike so the steps don't tell which addresses have an account.
 */
export const RESET_CODE_REFUSED =
  "The code is wrong or has expired. Ask for a new code if you need one.";

/**
 * Checked in place of the stored code when there is no usable one, so the
 * reset step does the same work for every address. Random per process: it
 * never matches anything sent by email.
 */
const STAND_IN_CODE = randomBytes(16).toString("hex");
export const standInResetCode = (): string => STAND_IN_CODE;

const normEmail = (email: string) => email.trim().toLowerCase();
const codeHash = (code: string) => createHash("sha256").update(code.trim().toUpperCase()).digest("hex");

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Codes entered on this server: email -> hash of the code and when. */
const entered = new Map<string, { hash: string; at: number }>();
/** Wrong codes per email in the current window. */
const wrong = new Map<string, { count: number; since: number }>();

/** Too many wrong codes for this email in the last 15 minutes. */
export function tooManyWrongCodes(email: string, now = Date.now()): boolean {
  const w = wrong.get(normEmail(email));
  if (!w) return false;
  if (now - w.since > WRONG_CODE_WINDOW_MS) {
    wrong.delete(normEmail(email));
    return false;
  }
  return w.count >= MAX_WRONG_CODES;
}

export function recordWrongCode(email: string, now = Date.now()): void {
  const key = normEmail(email);
  const w = wrong.get(key);
  if (!w || now - w.since > WRONG_CODE_WINDOW_MS) wrong.set(key, { count: 1, since: now });
  else w.count += 1;
}

/** The right code was entered: returns the reset token for the reset step. */
export function codeEntered(email: string, code: string, now = Date.now()): string {
  const key = normEmail(email);
  wrong.delete(key);
  entered.set(key, { hash: codeHash(code), at: now });
  return jwt.sign(
    { purpose: RESET_PROOF_PURPOSE, email: key, ch: codeHash(code) },
    sessionTokenSecret(),
    { algorithm: "HS256", expiresIn: Math.floor(PROOF_TTL_MS / 1000) },
  );
}

/**
 * Whether the reset step may set a new password for this email, given the
 * code currently stored for the account.
 */
export function resetAllowed(
  input: { email: string; storedCode: string | null | undefined; resetToken?: unknown; code?: unknown },
  now = Date.now(),
): boolean {
  const key = normEmail(input.email);
  if (!input.storedCode) return false;
  const stored = codeHash(input.storedCode);

  if (typeof input.resetToken === "string" && input.resetToken) {
    try {
      const claims = jwt.verify(input.resetToken, sessionTokenSecret(), {
        algorithms: ["HS256"],
        clockTimestamp: Math.floor(now / 1000),
      }) as Record<string, unknown>;
      return (
        claims.purpose === RESET_PROOF_PURPOSE &&
        claims.email === key &&
        typeof claims.ch === "string" &&
        sameText(claims.ch, stored)
      );
    } catch {
      return false;
    }
  }

  if (typeof input.code === "string" && input.code) {
    return sameText(codeHash(input.code), stored);
  }

  return codeEnteredRecently(key, stored, now);
}

function codeEnteredRecently(key: string, storedHash: string, now: number): boolean {
  const e = entered.get(key);
  if (!e) return false;
  if (now - e.at > PROOF_TTL_MS) {
    entered.delete(key);
    return false;
  }
  return sameText(e.hash, storedHash);
}

/** After a reset: the code is used up. */
export function resetDone(email: string): void {
  entered.delete(normEmail(email));
}

/** Tests only. */
export function _resetPasswordResetState(): void {
  entered.clear();
  wrong.clear();
}
