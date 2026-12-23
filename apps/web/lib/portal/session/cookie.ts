// apps/web/lib/portal/session/cookie.ts
//
// The portal's two cookies (docs/features/patient-portal/contract.md → Session cookie):
//
//   - the session: `fl_portal`, or `__Host-fl_portal` when the server's own address is https
//     (Secure, Path=/, no Domain). HttpOnly, SameSite=Lax: a tap in Telegram opens the page from
//     another site, and Strict would hide the cookie on that first load.
//   - the pairing secret: `fl_portal_pair`, Path=/api/portal/sign-in, 5 minutes, HttpOnly.
//
// Values are random tokens; the database holds only their hashes. Staff code never reads these
// cookies and this file never reads a staff one.

import type { NextRequest, NextResponse } from "next/server";
import { PORTAL_ROUTES, PORTAL_TIMINGS } from "@firstline/shared/patient-portal";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { isTokenShape } from "./tokens";

export const SESSION_COOKIE = "fl_portal";
export const SESSION_COOKIE_HTTPS = "__Host-fl_portal";
export const PAIRING_COOKIE = "fl_portal_pair";
/** The sign-in routes' folder (/api/portal/sign-in): only the pairing poll needs the secret. */
export const PAIRING_COOKIE_PATH = PORTAL_ROUTES.api.pairing.slice(0, PORTAL_ROUTES.api.pairing.lastIndexOf("/"));

/** Whether this server is reached over https (its own address, NEXTAUTH_URL). */
export function portalCookiesSecure(baseUrl: string = getServerBaseUrl()): boolean {
  return /^https:\/\//i.test(baseUrl);
}

/** The session cookie's name on this server. */
export function sessionCookieName(secure: boolean = portalCookiesSecure()): string {
  return secure ? SESSION_COOKIE_HTTPS : SESSION_COOKIE;
}

/** Anything with a cookie jar: a route's request, or `await cookies()` in a page. */
export interface CookieReader {
  get(name: string): { value: string } | undefined;
}

/** The session token from a cookie jar, or null when there is none of the right shape. */
export function readPortalToken(jar: CookieReader, secure: boolean = portalCookiesSecure()): string | null {
  const value = jar.get(sessionCookieName(secure))?.value;
  return isTokenShape(value) ? value : null;
}

export function readPortalTokenFromRequest(request: NextRequest): string | null {
  return readPortalToken(request.cookies);
}

/** The pairing secret of this browser, or null. */
export function readPairingSecret(request: NextRequest): string | null {
  const value = request.cookies.get(PAIRING_COOKIE)?.value;
  return isTokenShape(value) ? value : null;
}

export function setSessionCookie(response: NextResponse, token: string, maxAgeSeconds: number): void {
  const secure = portalCookiesSecure();
  response.cookies.set({
    name: sessionCookieName(secure),
    value: token,
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: Math.max(60, Math.floor(maxAgeSeconds)),
  });
}

export function clearSessionCookie(response: NextResponse): void {
  const secure = portalCookiesSecure();
  response.cookies.set({
    name: sessionCookieName(secure),
    value: "",
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function setPairingCookie(response: NextResponse, secret: string): void {
  response.cookies.set({
    name: PAIRING_COOKIE,
    value: secret,
    httpOnly: true,
    secure: portalCookiesSecure(),
    sameSite: "lax",
    path: PAIRING_COOKIE_PATH,
    maxAge: PORTAL_TIMINGS.pairingTtlMin * 60,
  });
}

export function clearPairingCookie(response: NextResponse): void {
  response.cookies.set({
    name: PAIRING_COOKIE,
    value: "",
    httpOnly: true,
    secure: portalCookiesSecure(),
    sameSite: "lax",
    path: PAIRING_COOKIE_PATH,
    maxAge: 0,
  });
}
