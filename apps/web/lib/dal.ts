// Docs: https://docs.firstline.care/developers/security-model/
// apps/web/lib/dal.ts
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { PHONE_APP_HEADER, notePhoneApp } from "@/lib/sessions/phoneBuilds";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import {
  bearerToken,
  readSessionToken,
  sessionTokenIsTooOld,
  tokenVersionIsCurrent,
} from "@/lib/sessionToken";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { personSpecialtiesExtra } from "@/lib/specialties/read";
import { noteDemoActivity } from "@/lib/demo/activity";
import {
  checkStaffSession,
  noteStaffSessionActivity,
  type StaffSessionAdoption,
} from "@/lib/sessions";
import { TEST_ACCOUNT_GATE, testAccountEnded } from "@/lib/testAccounts/gate";
import { noteTestAccountUse } from "@/lib/testAccounts/use";
import type { WebSessionEndReason } from "@/lib/webSessions";
import { sessionEndCode, type SessionEndReason, type StaffSessionEndReason } from "@firstline/shared/user";

/**
 * User session information
 */
export interface UserSession {
  isAuth: true;
  userId: string;
  email: string;
  accountType?: string;
  isAdmin?: boolean;
  doctorSpecialty?: string[];
  firstName?: string;
  lastName?: string;
  city?: string;
  /**
   * Demo servers only: the visitor's space (their own copy of the patients,
   * lib/demo/spaces.ts). Null or absent for every other account and on every
   * organization's server. Read from the database on every request.
   */
  demoSpace?: string | null;
}

/**
 * Verify the user's session - works for both web (NextAuth) and mobile (JWT) clients
 * This is the primary function to use for authentication checks in Server Components,
 * Server Actions, and Route Handlers.
 *
 * Uses React's cache() to memoize the result during a render pass.
 *
 * @param options - Configuration options
 * @param options.redirectTo - Where to redirect if not authenticated (default: /auth/login)
 * @param options.noRedirect - If true, returns null instead of redirecting
 * @returns UserSession object or null (if noRedirect is true)
 */
export const verifySession = cache(
  async (options?: {
    redirectTo?: string;
    noRedirect?: boolean;
  }): Promise<UserSession | null> => {
    // Try NextAuth session first (web clients)
    const session = await getServerSession(authOptions);

    if (session?.user?.id) {
      // Admin flag, account type and specialties come from the account read
      // (once per request), the same as on API routes.
      const current = await applyCurrentAccountState(
        {
          isAuth: true,
          userId: session.user.id,
          email: session.user.email || "",
          firstName: session.user.firstName,
          lastName: session.user.lastName,
          city: session.user.city,
        },
        false,
      );
      if (current) {
        // A demo server notes that someone is using it (nothing happens anywhere else).
        noteDemoActivity(current.userId);
        return current;
      }
      if (options?.noRedirect) return null;
      redirect(options?.redirectTo || "/auth/login");
    }
    if (!options?.noRedirect && !options?.redirectTo) {
      // A cookie NextAuth no longer accepts: the sign-in page says why.
      const ended = await endedWebSessionReason();
      if (ended) redirect(`/auth/login?reason=${sessionEndCode(ended)}`);
    }

    // Try JWT token (mobile clients)
    // We need to construct a mock request object with headers
    const cookieStore = await cookies();
    const authHeader = cookieStore.get("authorization")?.value;

    // Note: In Route Handlers and Server Actions, we'll need to pass the request
    // For Server Components, we rely on NextAuth session only
    if (!authHeader) {
      if (options?.noRedirect) {
        return null;
      }

      const redirectPath = options?.redirectTo || "/auth/login";
      redirect(redirectPath);
    }

    // This path is less common since mobile clients typically hit API routes
    // which have direct access to the request object
    if (options?.noRedirect) {
      return null;
    }

    const redirectPath = options?.redirectTo || "/auth/login";
    redirect(redirectPath);
  },
);

/**
 * Verify session from a request object (for API routes and Server Actions)
 * This version has access to the full request including Authorization headers
 *
 * @param request - The Next.js request object
 * @param options - Configuration options
 * @returns UserSession object or null
 */
export async function verifySessionFromRequest(
  request: Request,
  options?: { noRedirect?: boolean; allowPending?: boolean },
): Promise<UserSession | null> {
  const session = await readSessionFromRequest(request);
  if (!session) return null;
  const current = await applyCurrentAccountState(session, options?.allowPending === true);
  // A demo server notes that someone is using it, at most once a minute
  // (lib/demo/activity.ts). Without DEMO_MODE this returns at once.
  if (current) noteDemoActivity(current.userId);
  // A phone's stated build (X-Firstline-App) is kept on its session row, written only when it
  // changes (lib/sessions/phoneBuilds.ts). Not awaited.
  if (current && session.bearerSessionId) {
    void notePhoneApp(session.bearerSessionId, request.headers.get(PHONE_APP_HEADER));
  }
  return current;
}

/**
 * Why `verifySessionFromRequest` gave no session, for a 401 the phone can explain.
 * Call it only after that returned null. It reads the presented session (cookie or
 * Bearer token) and that session's own account, never an id from the URL or body:
 * - "expired": no session, or a token that is invalid or expired,
 * - "too_old": a Bearer session token signed for an older data shape than the
 *   server's (lib/dataShape.ts): the app has to be updated,
 * - "removed": the account the session belongs to no longer exists,
 * - "not_approved": the account isn't approved (pending or denied),
 * - "signed_out_elsewhere": the Bearer token's version is old (password changed,
 *   denial, signed out on all devices),
 * - a staff session end reason (`signed_out`, `ended_by_admin`, ...): the
 *   session the token or cookie names has ended (lib/sessions/); a token or
 *   cookie that names no session is "expired",
 * - null: none of these (the session would be accepted).
 * A browser's cookie that NextAuth no longer accepts is read here only for
 * its own account and session, to say which of these it is.
 */
export async function sessionEndReason(
  request: Request,
): Promise<SessionEndReason | StaffSessionEndReason | "too_old" | null> {
  const session = await readSessionFromRequest(request);
  if (!session) {
    const token = bearerToken(request.headers.get("authorization"));
    if (token) return sessionTokenIsTooOld(token) ? "too_old" : "expired";
    return (await endedWebSessionReason()) ?? "expired";
  }
  const user = await readAccount(session.userId);
  // A temporary test account whose time is up is gone as far as a session can tell.
  if (!user || testAccountEnded(user)) return "removed";
  if (!user.authorized) return "not_approved";
  if (
    session.bearerTokenVersion !== undefined &&
    !tokenVersionIsCurrent(
      { tokenVersion: session.bearerTokenVersion },
      user.tokenVersion,
    )
  ) {
    return "signed_out_elsewhere";
  }
  if (session.bearerTokenVersion !== undefined) {
    const check = await checkStaffSession(
      session.bearerSessionId,
      user.id,
      new Date(),
      session.bearerAdoption,
    );
    if (!check.ok) return check.reason === "missing" ? "expired" : check.reason;
  }
  return null;
}

/** Why the request's NextAuth cookie ended, when it carries one NextAuth refused. */
async function endedWebSessionReason(): Promise<WebSessionEndReason | null> {
  const secret = process.env.NEXTAUTH_SECRET ?? "";
  if (!secret) return null;
  try {
    const store = await cookies();
    if (typeof store.getAll !== "function") return null;
    // Loaded here: only a refused request reads them.
    const { sessionCookieParts } = await import("@/lib/webSessionCookie");
    const parts = sessionCookieParts(store.getAll());
    if (!parts) return null;
    const { decode } = await import("next-auth/jwt");
    const token = await decode({ token: parts.value, secret });
    if (!token) return null;
    const { webSessionEndReason } = await import("@/lib/webSessions");
    return await webSessionEndReason(token);
  } catch {
    return null;
  }
}

/** A session read from the request, before the account is checked. */
type RequestSession = UserSession & {
  /** Set when the session came from a Bearer session token. */
  bearerTokenVersion?: number;
  /** The staff session the Bearer token names (`sid`), when it names one. */
  bearerSessionId?: string;
  /** Set for a phone's token from before sessions: its row is written at first use. */
  bearerAdoption?: StaffSessionAdoption;
};

/**
 * The account fields every session check needs, read once per request: in
 * server components React's cache() shares the read between every
 * verifySession() call of one render; elsewhere (route handlers) each call
 * reads the database.
 */
const readAccount = cache(async (userId: string) =>
  db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: {
      id: true,
      email: true,
      authorized: true,
      accountType: true,
      tokenVersion: true,
      demoSpace: true,
    },
    extras: personSpecialtiesExtra(),
    with: { admin: true, testAccount: TEST_ACCOUNT_GATE },
  }),
);

/**
 * Re-read the account from the database on every request.
 *
 * Session tokens (NextAuth and mobile JWTs) last 30 days and carry a snapshot of
 * the account. Without this check, a pending or denied account could call the
 * API with its mobile token, and removing an admin or denying a user would not
 * take effect until their token expired.
 *
 * - Accounts that are not approved get no session, unless the route opts in with
 *   `allowPending` (only the waiting-room endpoints do).
 * - Admin flag, account type and specialties come from the database, not the
 *   token or the session cookie (web pages and API routes alike).
 * - A Bearer session token must carry the account's current token version
 *   (raised on password change and denial; see lib/sessionToken.ts), and name
 *   a staff session of this account that is still open (lib/sessions/). The
 *   browser's cookie is held to the same in the NextAuth `jwt` callback.
 */
async function applyCurrentAccountState(
  session: RequestSession,
  allowPending: boolean,
): Promise<UserSession | null> {
  const user = await readAccount(session.userId);

  if (!user) return null;
  // A temporary test account past its time (or with test accounts switched off) has no
  // session, waiting-room routes included (lib/testAccounts/gate.ts).
  if (testAccountEnded(user)) return null;
  if (!user.authorized && !allowPending) return null;
  if (
    session.bearerTokenVersion !== undefined &&
    !tokenVersionIsCurrent(
      { tokenVersion: session.bearerTokenVersion },
      user.tokenVersion,
    )
  ) {
    return null;
  }
  if (session.bearerTokenVersion !== undefined) {
    // Ended (sign-out, an admin, a password change) or never named: refused.
    // A row that can't be read throws, as an account that can't be read does;
    // so does the row of a phone's older token that can't be written.
    const check = await checkStaffSession(
      session.bearerSessionId,
      user.id,
      new Date(),
      session.bearerAdoption,
    );
    if (!check.ok) return null;
  }

  // A phone's accepted token notes the phone's last activity (lib/sessions/).
  // Not awaited.
  if (session.bearerSessionId) void noteStaffSessionActivity(session.bearerSessionId);

  // The session is accepted. For a test account that is its last use (lib/testAccounts/use.ts);
  // for every other account the call returns at once.
  await noteTestAccountUse(user);

  const {
    bearerTokenVersion: _version,
    bearerSessionId: _session,
    bearerAdoption: _adoption,
    ...rest
  } = session;
  return {
    ...rest,
    accountType: user.accountType,
    isAdmin: !!user.admin,
    doctorSpecialty: user.doctorSpecialty ?? undefined,
    demoSpace: user.demoSpace ?? null,
  };
}

async function readSessionFromRequest(
  request: Request,
): Promise<RequestSession | null> {
  // Try NextAuth session first (web clients)
  const session = await getServerSession(authOptions);

  if (session?.user?.id) {
    // Admin flag, account type and specialties: from the database only
    // (applyCurrentAccountState), never from the session cookie.
    return {
      isAuth: true,
      userId: session.user.id,
      email: session.user.email || "",
      firstName: session.user.firstName,
      lastName: session.user.lastName,
      city: session.user.city,
    };
  }

  // Bearer session token (phone app): HS256 only, purpose "api_session"
  // (older tokens without a purpose until the cutoff in lib/sessionToken.ts).
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return null;

  const claims = readSessionToken(token);
  if (!claims) return null;

  return {
    isAuth: true,
    userId: claims.id,
    email: claims.email,
    // Admin flag, account type and specialties: from the database only
    // (applyCurrentAccountState), never from the token.
    firstName: claims.firstName,
    lastName: claims.lastName,
    bearerTokenVersion: claims.tokenVersion,
    ...(claims.sessionId ? { bearerSessionId: claims.sessionId } : {}),
    ...(claims.adoption ? { bearerAdoption: claims.adoption } : {}),
  };
}

/**
 * Require admin access - throws/redirects if user is not an admin
 *
 * @param session - Optional pre-verified session
 * @param options - Configuration options
 * @returns UserSession with isAdmin: true
 */
export async function requireAdmin(
  session?: UserSession | null,
  options?: { redirectTo?: string; noRedirect?: boolean },
): Promise<UserSession> {
  const userSession = session || (await verifySession({ noRedirect: true }));

  if (!userSession || !userSession.isAdmin) {
    console.log("❌ [DAL] Admin access denied");

    if (options?.noRedirect) {
      throw new Error("Unauthorized: Admin access required");
    }

    const redirectPath = options?.redirectTo || "/";
    redirect(redirectPath);
  }

  return userSession;
}

/**
 * Check if user has a specific role or account type
 *
 * @param session - User session
 * @param allowedTypes - Array of allowed account types
 * @returns boolean
 */
export function hasAccountType(
  session: UserSession | null,
  allowedTypes: string[],
): boolean {
  if (!session || !session.accountType) {
    return false;
  }

  return allowedTypes.includes(session.accountType);
}

/**
 * Verify session and check account type in one call
 *
 * @param allowedTypes - Array of allowed account types
 * @param options - Configuration options
 * @returns UserSession with verified account type
 */
export async function requireAccountType(
  allowedTypes: string[],
  options?: { redirectTo?: string; noRedirect?: boolean },
): Promise<UserSession> {
  const session = await verifySession({ noRedirect: true });

  if (!session || !hasAccountType(session, allowedTypes)) {
    console.log(
      "❌ [DAL] Account type access denied. Required:",
      allowedTypes,
      "User has:",
      session?.accountType || "none",
    );

    if (options?.noRedirect) {
      throw new Error(
        `Unauthorized: Required account type: ${allowedTypes.join(", ")}`,
      );
    }

    const redirectPath = options?.redirectTo || "/";
    redirect(redirectPath);
  }

  return session;
}
