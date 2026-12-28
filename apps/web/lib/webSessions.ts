// apps/web/lib/webSessions.ts
// Web sign-ins (the NextAuth session cookie) carry the account's web session
// version (`wv`). A password change or reset raises `users.web_session_version`,
// which ends every web session issued before: the session check below fails,
// NextAuth clears the cookie and the browser is signed out.
//
// Phone sessions have their own number (`users.token_version`,
// lib/sessionToken.ts), so ending phone sessions leaves web sign-ins alone.
//
// Each web sign-in also names its staff session (`sid`, lib/sessions/): a
// cookie whose session has ended (sign-out, an admin, a password change) or
// that names none is refused too (checkWebStaffSession, below).
import { eq, sql } from "drizzle-orm";
import { db } from "@/db/connection";
import { users } from "@/db/schema";
import { personSpecialtiesExtra } from "@/lib/specialties/read";
import { checkStaffSession } from "@/lib/sessions";
import { TEST_ACCOUNT_GATE, testAccountEnded } from "@/lib/testAccounts/gate";
import type { SessionEndReason, StaffSessionEndReason } from "@firstline/shared/user";

/** Why a web session ended, in the words of the 401 codes (@firstline/shared/user). */
export type WebSessionEndReason = SessionEndReason | StaffSessionEndReason;

export class WebSessionEndedError extends Error {
  readonly reason: WebSessionEndReason;
  constructor(reason: WebSessionEndReason = "signed_out_elsewhere") {
    super("This web session has ended. Sign in again.");
    this.name = "WebSessionEndedError";
    this.reason = reason;
  }
}

/** The session's version, 0 for sessions issued before sessions carried one. */
export function webSessionVersionOf(token: { wv?: unknown }): number {
  return typeof token.wv === "number" && Number.isInteger(token.wv) ? token.wv : 0;
}

/** What a web session may do, as the database says now. */
export interface WebSessionRights {
  isAdmin: boolean;
  accountType: string | null;
  doctorSpecialty: string[];
}

type WebSessionState =
  | { current: false; reason: "removed" | "signed_out_elsewhere" }
  /** `rights` is missing when the account could not be read. */
  | { current: true; rights?: WebSessionRights };

/**
 * One account read per call: whether the session is still current and what
 * the account may do now. A failed lookup keeps the session but gives no
 * rights: every route and server page reads the account again before
 * answering (lib/dal.ts), so nothing is served without the database.
 */
async function readWebSession(
  userId: string,
  token: { wv?: unknown },
): Promise<WebSessionState> {
  let row:
    | {
        webSessionVersion: number;
        accountType?: string | null;
        doctorSpecialty?: string[] | null;
        admin?: unknown;
        email?: string | null;
        testAccount?: { expiresAt: Date | null } | null;
      }
    | undefined;
  try {
    row = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { webSessionVersion: true, accountType: true, email: true },
      extras: personSpecialtiesExtra(),
      with: { admin: { columns: { id: true } }, testAccount: TEST_ACCOUNT_GATE },
    });
  } catch (error) {
    console.error(
      "[auth] web session check failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { current: true };
  }
  if (!row) return { current: false, reason: "removed" };
  // A temporary test account past its time: the web session ends, as for a removed account
  // (lib/testAccounts/gate.ts).
  if (testAccountEnded(row)) return { current: false, reason: "removed" };
  if (webSessionVersionOf(token) !== (row.webSessionVersion ?? 0)) {
    return { current: false, reason: "signed_out_elsewhere" };
  }
  return {
    current: true,
    rights: {
      isAdmin: !!row.admin,
      accountType: row.accountType ?? null,
      doctorSpecialty: row.doctorSpecialty ?? [],
    },
  };
}

/** Whether a web session for this account is still current (see readWebSession). */
export async function webSessionIsCurrent(
  userId: string,
  token: { wv?: unknown },
): Promise<boolean> {
  return (await readWebSession(userId, token)).current;
}

function tokenUserId(token: { id?: unknown; sub?: unknown }): string {
  return typeof token.id === "string" && token.id
    ? token.id
    : typeof token.sub === "string"
      ? token.sub
      : "";
}

/**
 * For the NextAuth `jwt` callback on an existing session: throws
 * WebSessionEndedError when the session has ended (NextAuth then clears the
 * session cookie).
 */
export async function requireCurrentWebSession(token: {
  id?: unknown;
  sub?: unknown;
  wv?: unknown;
}): Promise<void> {
  await currentWebSessionRights(token);
}

/**
 * Like requireCurrentWebSession, and also returns the account's rights as the
 * database has them now (undefined when there is no id or the read failed).
 * The jwt callback copies them into the session, so the cookie and
 * useSession() follow a promotion or removal at the next session read, with
 * no new sign-in. Server checks read the account through lib/dal.ts;
 * proxy.ts uses the cookie's isAdmin only to pick a redirect.
 */
export async function currentWebSessionRights(token: {
  id?: unknown;
  sub?: unknown;
  wv?: unknown;
}): Promise<WebSessionRights | undefined> {
  const id = tokenUserId(token);
  if (!id) return undefined;
  const state = await readWebSession(id, token);
  if (!state.current) throw new WebSessionEndedError(state.reason);
  return state.rights;
}

/**
 * For the NextAuth `jwt` callback on an existing session, after the version
 * check: the staff session the cookie names must be this account's and open.
 * Throws WebSessionEndedError with the row's reason (`expired` for a cookie
 * that names no session: browsers sign in once after the update, plan Q6 and
 * Q31; only phone tokens are adopted, lib/sessions/adoption.ts).
 * Answers "unread" when the row could not be read: the caller then accepts
 * nothing for this read but keeps the cookie, so a short database outage does
 * not sign every browser out.
 */
export async function checkWebStaffSession(token: {
  id?: unknown;
  sub?: unknown;
  sid?: unknown;
}): Promise<"open" | "unread"> {
  const id = tokenUserId(token);
  if (!id) throw new WebSessionEndedError("expired");
  let check: Awaited<ReturnType<typeof checkStaffSession>>;
  try {
    check = await checkStaffSession(token.sid, id);
  } catch (error) {
    console.error(
      "[auth] web session check failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return "unread";
  }
  if (!check.ok) {
    throw new WebSessionEndedError(check.reason === "missing" ? "expired" : check.reason);
  }
  return "open";
}

/**
 * Both checks of an existing web session, for the NextAuth `jwt` callback: the
 * version (currentWebSessionRights) and the staff session
 * (checkWebStaffSession). Throws WebSessionEndedError with the most telling
 * reason: when the version moved on because the account's sessions were ended
 * (a password change or reset, denial, a two-step reset), the session row's
 * own reason says who ended it. `unread`: the row could not be read.
 */
export async function currentWebSession(token: {
  id?: unknown;
  sub?: unknown;
  wv?: unknown;
  sid?: unknown;
}): Promise<{ rights?: WebSessionRights; unread: boolean }> {
  let rights: WebSessionRights | undefined;
  try {
    rights = await currentWebSessionRights(token);
  } catch (error) {
    if (error instanceof WebSessionEndedError && error.reason === "signed_out_elsewhere") {
      const ended = await checkWebStaffSession(token).catch((e: unknown) => e);
      if (ended instanceof WebSessionEndedError && ended.reason !== "expired") throw ended;
    }
    throw error;
  }
  return { rights, unread: (await checkWebStaffSession(token)) === "unread" };
}

/**
 * Why a decoded session cookie is no longer accepted, or null when it would
 * be (or the database could not tell). Reads only the cookie's own account and
 * session: for the 401 code and the sign-in page's words.
 */
export async function webSessionEndReason(token: {
  id?: unknown;
  sub?: unknown;
  wv?: unknown;
  sid?: unknown;
}): Promise<WebSessionEndReason | null> {
  try {
    if (!tokenUserId(token)) return "expired";
    await currentWebSession(token);
    return null;
  } catch (error) {
    if (error instanceof WebSessionEndedError) return error.reason;
    return null;
  }
}


/**
 * Value for `users.web_session_version` in an update that ends every web
 * session the account has (password change). Use inside `.set({ ... })`.
 */
export const nextWebSessionVersion = () => sql`${users.webSessionVersion} + 1`;
