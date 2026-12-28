// Docs: https://docs.firstline.care/developers/auth-and-sessions/
// apps/web/lib/sessionToken.ts
// API session tokens: the 30-day Bearer token the phone app (and the web
// session's `user.token`) sends to API routes.
//
// A session token:
// - is signed with HS256 only (other algorithms are refused),
// - names its purpose (`purpose: "api_session"`), so a token minted for
//   something else (a sign-in step, a PowerSync connection) never counts as a
//   session,
// - carries the account's token version (`tv`). Raising `users.token_version`
//   (password change, denial) ends every session token issued before,
// - carries the server's data shape number at the moment it was signed (`ds`,
//   lib/dataShape.ts). A token whose number is lower than the server's now is
//   refused; a token without one (issued before tokens carried it) counts as 1,
// - names the staff session it belongs to (`sid`, lib/sessions/). A phone's
//   token from before sessions were written names none: it is read with a
//   session id made from the token (lib/sessions/adoption.ts), whose row is
//   written at its next contact. Other tokens without `sid` name no session
//   and are refused by the session check.
//
// Everything that accepts a Bearer session token goes through
// `readSessionToken` and then `tokenVersionIsCurrent` against the database.
import jwt from "jsonwebtoken";
import { serverDataShape } from "@/lib/dataShape";
import { JWT_CONFIG } from "@/lib/jwt-config";
import { isStaffSessionId } from "@/lib/sessions/rules";
import { preSessionsPhoneToken, type StaffSessionAdoption } from "@/lib/sessions/adoption";

export const SESSION_TOKEN_PURPOSE = "api_session";
export const SESSION_TOKEN_ALGORITHM = "HS256" as const;

/**
 * Session tokens issued before tokens named their purpose have no `purpose`
 * claim. They are accepted until this date so nobody is signed out by the
 * update; they last 30 days, so pick a date at least 30 days after this
 * change reaches every server.
 *
 * TODO(2027-02-15): after this date delete this constant and the `legacy`
 * branch in `readSessionToken`; tokens without a purpose are refused from then
 * on anyway.
 */
export const LEGACY_SESSION_TOKENS_ACCEPTED_UNTIL = new Date(
  "2027-02-15T00:00:00Z",
);

export function sessionTokenSecret(): string {
  // JWT_SECRET is not base64-encoded.
  return process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";
}

export interface SessionTokenUser {
  id: string;
  email: string;
  accountType?: string;
  isAdmin?: boolean;
  firstName?: string;
  lastName?: string;
  doctorSpecialty?: string[];
  /** The staff session the token belongs to (lib/sessions/), signed as `sid`. */
  sessionId?: string;
}

/**
 * What a session token is read for: whose it is and which token version it
 * carries. The admin flag, account type and specialties the token also
 * carries are left out on purpose: they are a copy from sign-in, so rights
 * are always read from the database (lib/dal.ts).
 */
export interface SessionTokenClaims {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  /** Token version the token was issued with (0 for tokens without one). */
  tokenVersion: number;
  /** Issued before tokens named their purpose. */
  legacy: boolean;
  /** The server's data shape when the token was signed (1 for tokens without one). */
  dataShape: number;
  /**
   * The staff session the token names (`sid`), or for a phone's token from
   * before sessions the id its adopted row has (then `adoption` is set).
   * Absent on other tokens without one.
   */
  sessionId?: string;
  /** Set when the session is a phone's from before sessions, written at first use. */
  adoption?: StaffSessionAdoption;
}

/** Sign a 30-day API session token for this account. */
export function signSessionToken(
  user: SessionTokenUser,
  tokenVersion: number,
  secret: string = sessionTokenSecret(),
): string {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      accountType: user.accountType,
      isAdmin: user.isAdmin,
      firstName: user.firstName,
      lastName: user.lastName,
      doctorSpecialty: user.doctorSpecialty ?? [],
      purpose: SESSION_TOKEN_PURPOSE,
      tv: tokenVersion,
      ds: serverDataShape(),
      sid: user.sessionId,
    },
    secret,
    {
      algorithm: SESSION_TOKEN_ALGORITHM,
      expiresIn: JWT_CONFIG.AUTH_TOKEN_EXPIRY,
    },
  );
}

/**
 * Check a session token's signature, algorithm, expiry, purpose and data shape.
 * Returns its claims, or null when it is not a session token or was signed for
 * an older data shape than the server's. The token version still has to be
 * compared with the account (`tokenVersionIsCurrent`).
 */
export function readSessionToken(
  token: string,
  options: { secret?: string; now?: Date } = {},
): SessionTokenClaims | null {
  const claims = verifySessionToken(token, options);
  return claims && claims.dataShape >= serverDataShape() ? claims : null;
}

/**
 * True for a token that is a session token in every way but was signed for an
 * older data shape than the server's. It grants nothing: it only lets a 401 say
 * why (`sessionEndReason` in lib/dal.ts).
 */
export function sessionTokenIsTooOld(
  token: string,
  options: { secret?: string; now?: Date } = {},
): boolean {
  const claims = verifySessionToken(token, options);
  return claims !== null && claims.dataShape < serverDataShape();
}

/** Signature, algorithm, expiry and purpose. The data shape is read here, not judged. */
function verifySessionToken(
  token: string,
  options: { secret?: string; now?: Date },
): SessionTokenClaims | null {
  const secret = options.secret ?? sessionTokenSecret();
  const now = options.now ?? new Date();
  if (!secret || !token) return null;

  let decoded: unknown;
  try {
    decoded = jwt.verify(token, secret, {
      algorithms: [SESSION_TOKEN_ALGORITHM],
      clockTimestamp: Math.floor(now.getTime() / 1000),
    });
  } catch {
    return null;
  }
  if (!decoded || typeof decoded !== "object") return null;
  const claims = decoded as Record<string, unknown>;

  if (typeof claims.id !== "string" || claims.id === "") return null;

  let legacy = false;
  if (claims.purpose === SESSION_TOKEN_PURPOSE) {
    legacy = false;
  } else if (
    claims.purpose === undefined &&
    now.getTime() < LEGACY_SESSION_TOKENS_ACCEPTED_UNTIL.getTime()
  ) {
    legacy = true;
  } else {
    return null;
  }

  return {
    id: claims.id,
    email: typeof claims.email === "string" ? claims.email : "",
    firstName:
      typeof claims.firstName === "string" ? claims.firstName : undefined,
    lastName: typeof claims.lastName === "string" ? claims.lastName : undefined,
    tokenVersion:
      typeof claims.tv === "number" && Number.isInteger(claims.tv)
        ? claims.tv
        : 0,
    legacy,
    // No number (a token from before tokens carried one), or anything that is
    // not a whole number of 1 or more, counts as 1.
    dataShape:
      typeof claims.ds === "number" &&
      Number.isSafeInteger(claims.ds) &&
      claims.ds >= 1
        ? claims.ds
        : 1,
    ...sessionOf(token, claims),
  };
}

/** The session a verified token names: its `sid`, or the adopted row of a phone's older token. */
function sessionOf(
  token: string,
  claims: Record<string, unknown>,
): Pick<SessionTokenClaims, "sessionId" | "adoption"> {
  if (isStaffSessionId(claims.sid)) return { sessionId: claims.sid };
  const adopted = preSessionsPhoneToken(token, claims);
  return adopted ? { sessionId: adopted.sessionId, adoption: adopted.adoption } : {};
}

/** The token was issued with the account's current token version. */
export function tokenVersionIsCurrent(
  claims: Pick<SessionTokenClaims, "tokenVersion">,
  accountTokenVersion: number | null | undefined,
): boolean {
  return claims.tokenVersion === (accountTokenVersion ?? 0);
}

/** Read the Bearer token from an Authorization header ("Bearer x" or "x"). */
export function bearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null;
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.substring(7)
    : authHeader;
  return token.trim() || null;
}
