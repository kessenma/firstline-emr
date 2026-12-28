// apps/web/lib/sessions/adoption.ts
//
// Phone session tokens issued before sessions were written name no staff
// session (no `sid`). Kyle's answer to Q31 of the sessions plan: such a phone
// keeps going and gets a session at its next contact; browsers sign in once.
//
// The rule, read from the token alone (no database):
// - the token names no session at all (no `sid` claim),
// - it was issued to a phone: phone tokens carry the account type and name
//   (lib/mobileSession.ts, the phone branch of the password change), the
//   browser's API token never did (lib/auth.ts signs id, email and the admin
//   flag),
// - it was issued before PHONE_TOKENS_ADOPTED_IF_ISSUED_BEFORE.
// Such a token gets a session id of its own, made from a hash of the token,
// so every request with it names the same row and two first requests at once
// write one row (the id is the primary key; checkStaffSession in ./index.ts
// writes it with "on conflict do nothing"). From then on the row is the
// token's session like any other: sign-out, an admin and a password change
// end it.
//
// Everything else without `sid` is refused, as before: browser cookies, the
// browser's API token, and phone tokens issued after the cutoff.

import { createHash } from "node:crypto";

/**
 * Sessions were written from Phase 0 on (migration 0100_staff_sessions, journal
 * time 27 Dec 2026 19:51 UTC). It reached the Firstline servers by 20:24 UTC
 * the same day; this is that time rounded up. Tokens last 30 days, so no token
 * is adopted after 26 Jan 2027 20:30 UTC.
 *
 * TODO(2027-02-01): delete this file and its callers; no token it adopts is
 * still valid then.
 */
export const PHONE_TOKENS_ADOPTED_IF_ISSUED_BEFORE = new Date("2026-12-27T20:30:00Z");

/** What the adopted row is made of, beyond its id and account. */
export interface StaffSessionAdoption {
  /** The token's `iat`: when the phone signed in. */
  createdAt: Date;
  /** The token's `exp`: the session ends when the token does. */
  expiresAt: Date;
}

/**
 * The session id an adopted token names: the first 16 bytes of the token's
 * SHA-256 hash, written as a UUID (version 8, the "custom" kind). Random ids
 * of new sign-ins are version 4, so the two never meet.
 */
export function adoptedSessionId(token: string): string {
  const bytes = createHash("sha256").update(token).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function issuedToPhone(claims: Record<string, unknown>): boolean {
  return (
    typeof claims.accountType === "string" ||
    typeof claims.firstName === "string" ||
    typeof claims.lastName === "string"
  );
}

/**
 * For a verified session token's claims: the session id and row of a phone
 * token from before sessions, or null for every other token (it names a
 * session, or is a browser's, or was issued after the cutoff).
 */
export function preSessionsPhoneToken(
  token: string,
  claims: Record<string, unknown>,
): { sessionId: string; adoption: StaffSessionAdoption } | null {
  if (claims.sid !== undefined) return null;
  if (!issuedToPhone(claims)) return null;
  const { iat, exp } = claims;
  if (typeof iat !== "number" || !Number.isFinite(iat)) return null;
  if (typeof exp !== "number" || !Number.isFinite(exp)) return null;
  if (iat * 1000 >= PHONE_TOKENS_ADOPTED_IF_ISSUED_BEFORE.getTime()) return null;
  return {
    sessionId: adoptedSessionId(token),
    adoption: { createdAt: new Date(iat * 1000), expiresAt: new Date(exp * 1000) },
  };
}
