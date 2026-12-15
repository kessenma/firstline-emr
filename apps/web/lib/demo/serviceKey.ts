// apps/web/lib/demo/serviceKey.ts
//
// "Authorization: Bearer <FIRSTLINE_SERVICE_KEY>" for the demo reset route.
// Compared in constant time, and a server with no key configured accepts
// nothing.

import { createHash, timingSafeEqual } from "crypto";

/** The token of a "Bearer <token>" header, or null. */
export function bearerToken(authorization: string | null | undefined): string | null {
  if (!authorization) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  return match ? match[1].trim() : null;
}

/**
 * True when `authorization` carries the configured service key. `configured`
 * is passed in by tests; routes leave it out.
 */
export function serviceKeyMatches(
  authorization: string | null | undefined,
  configured: string | undefined = process.env.FIRSTLINE_SERVICE_KEY,
): boolean {
  const expected = (configured ?? "").trim();
  if (expected === "") return false;
  const provided = bearerToken(authorization);
  if (!provided) return false;
  // Hashed first so both sides have the same length, whatever was sent.
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
