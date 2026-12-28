// apps/web/lib/sessions/endNotice.ts
//
// The web sign-in page says why a browser was signed out (sessions plan,
// Phase 1). When the server finds a browser's session ended (the NextAuth
// `jwt` callback, web sign-out), it leaves the reason's code in a short-lived
// cookie; the sign-in page reads it once, shows the sentence and removes it.
//
// The cookie holds only a code from @firstline/shared/user (SIGNED_OUT,
// ENDED_BY_ADMIN, ...): nothing about the person or the session. It is not
// httpOnly so the sign-in page's script can remove it after reading.
import { isSessionEndCode, type AnySessionEndCode } from "@firstline/shared/user";

export const SESSION_END_NOTICE_COOKIE = "firstline-session-ended";

/** Long enough to reach the sign-in page, short enough not to greet a later visit. */
export const SESSION_END_NOTICE_SECONDS = 5 * 60;

/**
 * Leave the code for the sign-in page on the current response. Works where
 * Next allows cookies to be set (route handlers, including the NextAuth
 * routes); elsewhere (a server component reading the session) it does
 * nothing, and the page's own redirect carries `?reason=` instead.
 */
export async function leaveSessionEndNotice(code: AnySessionEndCode): Promise<void> {
  if (!isSessionEndCode(code)) return;
  try {
    const { cookies } = await import("next/headers");
    (await cookies()).set(SESSION_END_NOTICE_COOKIE, code, {
      path: "/",
      maxAge: SESSION_END_NOTICE_SECONDS,
      sameSite: "lax",
      httpOnly: false,
      secure: (process.env.NEXTAUTH_URL ?? "").startsWith("https://"),
    });
  } catch {
    // No response to set it on: nothing to do.
  }
}
