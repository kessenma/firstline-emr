// apps/web/lib/webSessionCookie.ts
// Re-issue the browser's NextAuth session cookie with changed claims. Used when
// a signed-in password change raises the account's web session version: the
// browser that made the change gets a cookie carrying the new version (and a
// new API token), so it stays signed in while every other web session ends.
//
// Cookie names, options and chunking follow NextAuth v4 (core/lib/cookie.js):
// a value longer than one cookie is split into `<name>.0`, `<name>.1`, ...
import { decode, encode, type JWT } from "next-auth/jwt";
import type { NextRequest, NextResponse } from "next/server";

export const SESSION_COOKIE = "next-auth.session-token";
export const SECURE_SESSION_COOKIE = "__Secure-next-auth.session-token";
/** NextAuth's default session length (30 days), in seconds. */
export const WEB_SESSION_MAX_AGE = 30 * 24 * 60 * 60;
/** NextAuth: 4096 bytes per cookie minus an estimated 163 for name and options. */
export const SESSION_COOKIE_CHUNK = 4096 - 163;

interface CookieLike {
  name: string;
  value: string;
}

export interface SessionCookieParts {
  /** Base cookie name (secure or not), as the browser sent it. */
  name: string;
  secure: boolean;
  /** Every cookie name holding part of the session (chunks included). */
  names: string[];
  /** The joined value. */
  value: string;
}

/** The session cookie the browser sent, joined from its chunks. */
export function sessionCookieParts(cookies: CookieLike[]): SessionCookieParts | null {
  for (const [name, secure] of [
    [SECURE_SESSION_COOKIE, true],
    [SESSION_COOKIE, false],
  ] as const) {
    const parts = cookies.filter((c) => c.name.startsWith(name));
    if (parts.length === 0) continue;
    const suffix = (n: string) => {
      const last = Number.parseInt(n.split(".").pop() ?? "0", 10);
      return Number.isNaN(last) ? 0 : last;
    };
    parts.sort((a, b) => suffix(a.name) - suffix(b.name));
    return {
      name,
      secure,
      names: parts.map((p) => p.name),
      value: parts.map((p) => p.value).join(""),
    };
  }
  return null;
}

/** Split a session value into NextAuth-style chunks (one cookie when it fits). */
export function chunkSessionCookie(name: string, value: string): CookieLike[] {
  const count = Math.ceil(value.length / SESSION_COOKIE_CHUNK);
  if (count <= 1) return [{ name, value }];
  return Array.from({ length: count }, (_, i) => ({
    name: `${name}.${i}`,
    value: value.slice(i * SESSION_COOKIE_CHUNK, (i + 1) * SESSION_COOKIE_CHUNK),
  }));
}

export interface CookieWrite {
  name: string;
  value: string;
  maxAge: number;
}

export interface WebSessionCookie {
  parts: SessionCookieParts;
  token: JWT;
}

/** Read and decode the request's NextAuth session cookie, or null. */
export async function readWebSessionCookie(
  request: NextRequest,
  secret: string = process.env.NEXTAUTH_SECRET ?? "",
): Promise<WebSessionCookie | null> {
  if (!secret) return null;
  const parts = sessionCookieParts(request.cookies.getAll());
  if (!parts) return null;
  try {
    const token = await decode({ token: parts.value, secret });
    return token ? { parts, token } : null;
  } catch {
    return null;
  }
}

/**
 * The cookie writes that replace the session with `token`: the new value
 * (chunked when needed) plus a removal for each old chunk no longer used.
 */
export async function renewedSessionCookies(
  current: SessionCookieParts,
  token: JWT,
  secret: string = process.env.NEXTAUTH_SECRET ?? "",
): Promise<CookieWrite[]> {
  const value = await encode({ token, secret, maxAge: WEB_SESSION_MAX_AGE });
  const fresh = chunkSessionCookie(current.name, value);
  const freshNames = new Set(fresh.map((c) => c.name));
  return [
    ...current.names
      .filter((n) => !freshNames.has(n))
      .map((n) => ({ name: n, value: "", maxAge: 0 })),
    ...fresh.map((c) => ({ ...c, maxAge: WEB_SESSION_MAX_AGE })),
  ];
}

/** Put cookie writes on a response with NextAuth's session cookie options. */
export function setSessionCookies(
  response: NextResponse,
  writes: CookieWrite[],
  secure: boolean,
): void {
  for (const w of writes) {
    response.cookies.set(w.name, w.value, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure,
      maxAge: w.maxAge,
      expires: new Date(Date.now() + w.maxAge * 1000),
    });
  }
}
