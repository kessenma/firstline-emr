// apps/web/components/auth/sessionEndNotice.ts
//
// What the web sign-in page says when a browser was signed out (sessions plan,
// Phase 1). The code arrives as `?reason=` (a server page that found the
// session ended) or in the short-lived cookie the server leaves when it ends
// a browser's session (lib/sessions/endNotice.ts). Only known codes are shown;
// anything else shows nothing.
import {
  SESSION_END_CODES,
  STAFF_SESSION_END_CODES,
  isSessionEndCode,
  type AnySessionEndCode,
} from "@firstline/shared/user";

export const SESSION_END_NOTICE_COOKIE = "firstline-session-ended";

const SIGN_IN_AGAIN = "Sign in again to continue.";

const NOTICES: Record<AnySessionEndCode, string> = {
  [STAFF_SESSION_END_CODES.signed_out]: "You signed out.",
  [STAFF_SESSION_END_CODES.ended_by_you]: `You were signed out because you changed your password or signed out from another device. ${SIGN_IN_AGAIN}`,
  [STAFF_SESSION_END_CODES.ended_by_admin]: `An administrator signed you out. ${SIGN_IN_AGAIN}`,
  [STAFF_SESSION_END_CODES.idle]: `You were signed out after a time without activity. ${SIGN_IN_AGAIN}`,
  [STAFF_SESSION_END_CODES.max_age]: `Your session reached its time limit. ${SIGN_IN_AGAIN}`,
  [SESSION_END_CODES.expired]: `Your session has ended. ${SIGN_IN_AGAIN}`,
  [SESSION_END_CODES.signed_out_elsewhere]: `You were signed out because your password changed or you signed out on all devices. ${SIGN_IN_AGAIN}`,
  [SESSION_END_CODES.removed]: "This account no longer exists on this server.",
  [SESSION_END_CODES.not_approved]: "Your account is no longer approved. Ask an admin if you think this is a mistake.",
  [SESSION_END_CODES.too_old]: `Your session has ended. ${SIGN_IN_AGAIN}`,
};

/** The sentence for a session end code, or null for anything that is not one. */
export function sessionEndNotice(code: unknown): string | null {
  return isSessionEndCode(code) ? NOTICES[code] : null;
}

/** The code in a `document.cookie` string, or null. */
export function sessionEndCodeFromCookies(cookies: string): string | null {
  for (const part of cookies.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_END_NOTICE_COOKIE) {
      try {
        return decodeURIComponent(rest.join("="));
      } catch {
        return null;
      }
    }
  }
  return null;
}
