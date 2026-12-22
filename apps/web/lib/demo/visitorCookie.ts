// apps/web/lib/demo/visitorCookie.ts
//
// The browser's random visitor id on a demo server (docs/features/demo-per-visitor.md): the
// cookie's name and life, and how an id is made and read. Plain JavaScript with Web Crypto
// only (no node:crypto), so proxy.ts can use it in any runtime.

/** The web keeps the visitor's random id in this cookie (httpOnly, set by proxy.ts). */
export const DEMO_VISITOR_COOKIE = "fl_demo_visitor";

/** How long the cookie lives. A stale id just finds nothing and the visitor gets a new copy. */
export const DEMO_VISITOR_COOKIE_MAX_AGE_S = 30 * 24 * 60 * 60;

/**
 * A visitor id as a client sent it, or null when it is missing or not one the server could have
 * made (22-64 characters of base64url). Anything else is treated as "no id": the visitor gets a
 * new copy and a new id.
 */
export function parseVisitorKey(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{22,64}$/.test(value) ? value : null;
}

/** A new random visitor id: 128 bits, base64url (22 characters). */
export function newVisitorKey(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The visitor id from a Cookie header, or null. */
export function visitorKeyFromCookieHeader(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === DEMO_VISITOR_COOKIE) {
      let value = part.slice(eq + 1).trim();
      try {
        value = decodeURIComponent(value);
      } catch {
        return null;
      }
      return parseVisitorKey(value);
    }
  }
  return null;
}
