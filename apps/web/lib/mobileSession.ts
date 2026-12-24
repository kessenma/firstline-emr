// apps/web/lib/mobileSession.ts
//
// The body a phone gets when it is signed in: the long-lived API token, the
// short-lived sync token and the account. POST /api/auth/mobile-login answers
// with it after a password or passkey sign-in, and POST /api/demo/session
// answers with it for the seeded account a demo visitor enters as
// (docs/features/demo-mode-contract.md, section 2). One function builds it,
// so the two can't drift.
//
// Every phone sign-in starts a staff session (lib/sessions/): the routes call
// startPhoneSession, which writes the row and signs its id into the API token.

import jwt from "jsonwebtoken";
import { JWT_CONFIG } from "@/lib/jwt-config";
import { signSessionToken } from "@/lib/sessionToken";
import { startStaffSession } from "@/lib/sessions";
import { sessionAccountType, type SessionAccountType } from "@firstline/shared/user";

/** The columns of a `users` row (with its admin and settings rows) this reads. */
export interface MobileSessionAccount {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  accountType: string | null;
  countries: string[] | null;
  languages: string[] | null;
  doctorSpecialty: string[] | null;
  image: string | null;
  dob: Date | string | null;
  gender: string | null;
  authorized: boolean | null;
  approvalDate: Date | null;
  /** `users.token_version`: the API token carries it (lib/sessionToken.ts). */
  tokenVersion?: number | null;
  admin?: unknown;
  settings?: { id: string } | null;
}

export type MobileAccountType = SessionAccountType;

/**
 * The account type the phone is told. A stored word this code does not know is given as
 * "Unknown", never as triage (sessionAccountType in @firstline/shared/user).
 */
export function mobileAccountType(accountType: string | null | undefined): MobileAccountType {
  return sessionAccountType(accountType);
}

/**
 * Start the phone's staff session and answer the success body whose API token
 * carries it. `request` is the sign-in request (device label and address);
 * `dataShape` is the number the app stated, when the route has read it.
 */
export async function startPhoneSession(
  user: MobileSessionAccount,
  request: { headers: Headers },
  stated: { dataShape?: unknown } = {},
) {
  const sessionId = await startStaffSession({
    userId: user.id,
    kind: "phone",
    headers: request.headers,
    dataShape: stated.dataShape,
  });
  return mobileSessionBody(user, sessionId);
}

/**
 * Sign the two tokens and build the success body. The key order is part of
 * the answer phones already parse: don't reorder it (mobileSession.test.ts).
 * `sessionId` is the staff session the API token names (startPhoneSession);
 * null when none could be started.
 */
export function mobileSessionBody(user: MobileSessionAccount, sessionId: string | null) {
  // JWT_SECRET is not base64-encoded
  const JWT_SECRET = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";
  const accountType = mobileAccountType(user.accountType);

  // Create long-lived authentication token (30 days)
  // This token is used for API authentication and stays valid for 30 days
  const authToken = signSessionToken(
    {
      id: user.id,
      email: user.email,
      accountType,
      isAdmin: !!user.admin,
      firstName: user.firstName,
      lastName: user.lastName,
      doctorSpecialty: user.doctorSpecialty || [],
      sessionId: sessionId ?? undefined,
    },
    user.tokenVersion ?? 0,
    JWT_SECRET,
  );

  // Create short-lived PowerSync token (24 hours) - only for authorized users
  // Unapproved users don't need PowerSync access (they're in the WaitingRoom)
  // This token includes all required claims: sub, aud, iss, and custom kid header
  const powerSyncToken = user.authorized
    ? jwt.sign(
        {
          sub: user.id, // PowerSync requires 'sub' claim
          aud: JWT_CONFIG.AUDIENCE, // PowerSync requires 'aud' claim
          user_id: user.id,
          email: user.email,
        },
        JWT_SECRET,
        {
          expiresIn: JWT_CONFIG.POWERSYNC_TOKEN_EXPIRY,
          issuer: JWT_CONFIG.ISSUER, // PowerSync requires 'iss' claim
          header: {
            kid: JWT_CONFIG.KID,
            alg: JWT_CONFIG.ALG,
          },
        },
      )
    : null;

  // Return user data and token
  const responseUser = {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    accountType,
    city: "",
    countries: user.countries || [],
    languages: user.languages || [],
    doctorSpecialty: user.doctorSpecialty || [],
    image: user.image,
    isAdmin: !!user.admin,
    dob: user.dob,
    gender: user.gender,
    userSettingsId: user.settings?.id,
    authorized: !!user.authorized, // Include authorization status for WaitingRoom logic
    approvalDate: user.approvalDate ? user.approvalDate.toISOString() : null,
  };

  return {
    success: true as const,
    authToken, // Long-lived token for API authentication (30 days)
    powerSyncToken, // Short-lived token for PowerSync only (24 hours)
    token: authToken, // Backward compatibility - use authToken as main token
    user: responseUser,
  };
}

export type MobileSessionBody = ReturnType<typeof mobileSessionBody>;
