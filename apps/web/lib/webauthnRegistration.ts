// apps/web/lib/webauthnRegistration.ts
// Shared by /api/auth/webauthn/register/options and /verify: the cookie that
// carries the signed registration challenge, and the account's active passkeys.
import { and, eq } from "drizzle-orm";
import { db } from "@/db/connection";
import { passkeyCredentials } from "@/db/schema";

/** httpOnly cookie holding the signed challenge (lib/passkeyRegistration.ts). */
export const REGISTRATION_COOKIE = "webauthn_registration";

/** Cookies earlier releases set for the same step; removed whenever we touch it. */
const OLD_REGISTRATION_COOKIES = ["webauthn_challenge", "webauthn_user_id", "webauthn_email"];

interface CookieJar {
  delete(name: string): unknown;
}

export function clearOldRegistrationCookies(jar: CookieJar): void {
  for (const name of OLD_REGISTRATION_COOKIES) jar.delete(name);
}

export function clearRegistrationCookies(jar: CookieJar): void {
  jar.delete(REGISTRATION_COOKIE);
  clearOldRegistrationCookies(jar);
}

export async function activePasskeysOf(userId: string) {
  return db.query.passkeyCredentials.findMany({
    where: and(
      eq(passkeyCredentials.userId, userId),
      eq(passkeyCredentials.isActive, true),
    ),
    columns: { id: true },
  });
}
