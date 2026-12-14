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
//   (password change, denial) ends every session token issued before.
//
// Everything that accepts a Bearer session token goes through
// `readSessionToken` and then `tokenVersionIsCurrent` against the database.
import jwt from "jsonwebtoken";
import { JWT_CONFIG } from "@/lib/jwt-config";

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
}

export interface SessionTokenClaims extends SessionTokenUser {
  /** Token version the token was issued with (0 for tokens without one). */
  tokenVersion: number;
  /** Issued before tokens named their purpose. */
  legacy: boolean;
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
    },
    secret,
    {
      algorithm: SESSION_TOKEN_ALGORITHM,
      expiresIn: JWT_CONFIG.AUTH_TOKEN_EXPIRY,
    },
  );
}

/**
 * Check a session token's signature, algorithm, expiry and purpose. Returns its
 * claims, or null when it is not a session token. The token version still has
 * to be compared with the account (`tokenVersionIsCurrent`).
 */
export function readSessionToken(
  token: string,
  options: { secret?: string; now?: Date } = {},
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
    accountType:
      typeof claims.accountType === "string" ? claims.accountType : undefined,
    isAdmin: typeof claims.isAdmin === "boolean" ? claims.isAdmin : undefined,
    firstName:
      typeof claims.firstName === "string" ? claims.firstName : undefined,
    lastName: typeof claims.lastName === "string" ? claims.lastName : undefined,
    doctorSpecialty: Array.isArray(claims.doctorSpecialty)
      ? claims.doctorSpecialty.filter((s): s is string => typeof s === "string")
      : undefined,
    tokenVersion:
      typeof claims.tv === "number" && Number.isInteger(claims.tv)
        ? claims.tv
        : 0,
    legacy,
  };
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
