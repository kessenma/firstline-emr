// apps/web/lib/signInReturn.ts
//
// Where a person goes after signing in. The sign-in page reads `?next=`; only a few exact
// shapes are taken from it, and the admin one is rebuilt from its parts, so the result is
// always a path on this server (never another site).
import { isValidAdminSectionId } from "@firstline/shared/admin";

const ADMIN_PATH = "/admin";
const MAX_EMAIL_LENGTH = 254;

/**
 * The admin page, keeping only what opens one section: `section` (an id from the shared list)
 * and, for Password & 2FA Reset, the `email` it looks up. Everything else is dropped.
 */
export function adminReturnPath(params: URLSearchParams): string {
  const kept = new URLSearchParams();
  const section = params.get("section");
  if (section && isValidAdminSectionId(section)) {
    kept.set("section", section);
    const email = params.get("email");
    if (section === "password-reset" && email && email.length <= MAX_EMAIL_LENGTH && /^[^\s@]+@[^\s@]+$/.test(email)) {
      kept.set("email", email);
    }
  }
  const query = kept.toString();
  return query ? `${ADMIN_PATH}?${query}` : ADMIN_PATH;
}

/**
 * Normally /home. A Telegram notice's /go/<id> link and the Verify-Auth tool come back to
 * themselves, and the admin page comes back to its section (a signed-out /admin?section=<id>
 * link, see proxy.ts). Anything else goes home.
 */
export function postLoginPath(next: string | null | undefined): string {
  if (!next) return "/home";
  if (/^\/go\/[0-9a-f-]{36}$/.test(next) || next === "/verify-auth") return next;
  if (next === ADMIN_PATH || next.startsWith(`${ADMIN_PATH}?`)) {
    return adminReturnPath(new URLSearchParams(next.slice(ADMIN_PATH.length)));
  }
  return "/home";
}
