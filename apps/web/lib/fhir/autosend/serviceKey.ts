// lib/fhir/autosend/serviceKey.ts
// The telegram-bots container's tick carries `Authorization: Bearer <FIRSTLINE_SERVICE_KEY>`. The
// comparison runs in constant time over SHA-256 digests (equal length whatever was sent), and an
// unset or short key on the server refuses everything.

import { createHash, timingSafeEqual } from "node:crypto";

/** Shorter keys are treated as unset (a typo'd or empty variable must not open the route). */
export const MIN_SERVICE_KEY_LENGTH = 16;

export function serviceKeyMatches(authorization: string | null | undefined, serverKey: string | null | undefined): boolean {
  if (!serverKey || serverKey.length < MIN_SERVICE_KEY_LENGTH) return false;
  const m = /^Bearer\s+(.+)$/.exec(authorization ?? "");
  if (!m) return false;
  const a = createHash("sha256").update(m[1].trim(), "utf8").digest();
  const b = createHash("sha256").update(serverKey, "utf8").digest();
  return timingSafeEqual(a, b);
}
