// apps/web/lib/webSessions.ts
// Web sign-ins (the NextAuth session cookie) carry the account's web session
// version (`wv`). A password change or reset raises `users.web_session_version`,
// which ends every web session issued before: the session check below fails,
// NextAuth clears the cookie and the browser is signed out.
//
// Phone sessions have their own number (`users.token_version`,
// lib/sessionToken.ts), so ending phone sessions leaves web sign-ins alone.
import { eq, sql } from "drizzle-orm";
import { db } from "@/db/connection";
import { users } from "@/db/schema";
import { personSpecialtiesExtra } from "@/lib/specialties/read";
import { TEST_ACCOUNT_GATE, testAccountEnded } from "@/lib/testAccounts/gate";

export class WebSessionEndedError extends Error {
  constructor() {
    super("This web session has ended. Sign in again.");
    this.name = "WebSessionEndedError";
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
  | { current: false }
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
  if (!row) return { current: false };
  // A temporary test account past its time: the web session ends (lib/testAccounts/gate.ts).
  if (testAccountEnded(row)) return { current: false };
  if (webSessionVersionOf(token) !== (row.webSessionVersion ?? 0)) return { current: false };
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
  if (!state.current) throw new WebSessionEndedError();
  return state.rights;
}

/**
 * Value for `users.web_session_version` in an update that ends every web
 * session the account has (password change). Use inside `.set({ ... })`.
 */
export const nextWebSessionVersion = () => sql`${users.webSessionVersion} + 1`;
