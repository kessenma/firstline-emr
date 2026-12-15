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

/**
 * Whether a web session for this account is still current. A failed lookup
 * keeps the session: every route reads the account again before answering
 * (lib/dal.ts), so nothing is served without the database.
 */
export async function webSessionIsCurrent(
  userId: string,
  token: { wv?: unknown },
): Promise<boolean> {
  let row: { webSessionVersion: number } | undefined;
  try {
    row = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { webSessionVersion: true },
    });
  } catch (error) {
    console.error(
      "[auth] web session check failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return true;
  }
  if (!row) return false;
  return webSessionVersionOf(token) === (row.webSessionVersion ?? 0);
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
  const id =
    typeof token.id === "string" && token.id
      ? token.id
      : typeof token.sub === "string"
        ? token.sub
        : "";
  if (!id) return;
  if (!(await webSessionIsCurrent(id, token))) throw new WebSessionEndedError();
}

/**
 * Value for `users.web_session_version` in an update that ends every web
 * session the account has (password change). Use inside `.set({ ... })`.
 */
export const nextWebSessionVersion = () => sql`${users.webSessionVersion} + 1`;
