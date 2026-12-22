// apps/web/lib/demo/visitorRules.ts
//
// The parts of "a demo account of one's own" that need no database, so they run in unit tests:
// how a visitor's random id is read and stored, how an address is hashed, the limits, and when a
// visitor's copy counts as unused. lib/demo/visitors.ts does the database work.
//
// Plan and decisions: docs/features/demo-per-visitor.md. The browser cookie and the form of a
// visitor id are in ./visitorCookie (no node:crypto there, for proxy.ts).

import { createHash, createHmac, randomBytes } from "node:crypto";
import { DEMO_VISITOR_EMAIL_DOMAIN, type DemoRole } from "@firstline/shared/demo";

/** A copy nobody used for this long goes at the next cleanup (03:00 UTC). */
export const VISITOR_IDLE_MS = 24 * 60 * 60_000;

/** Signed-in requests move a copy's "last used" forward at most this often per process. */
export const VISITOR_TOUCH_MS = 10 * 60_000;

/** New copies one network may make per hour, and live copies the server holds in total. */
export const VISITOR_LIMITS = { newPerAddressPerHour: 10, liveTotal: 300 } as const;

export const VISITOR_TOO_MANY_NEW_MESSAGE =
  "Too many new demo visitors from this network. Try again in an hour.";
export const VISITOR_BUSY_MESSAGE = "The demo is busy. Try again in a few minutes.";

/** The demo day starts at 03:00 UTC, when the nightly job runs and the address key changes. */
export const DEMO_DAY_STARTS_AT_UTC_HOUR = 3;

/** What the database holds instead of the id: its SHA-256, hex. */
export function hashVisitorKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** A new key for hashing addresses: 32 random bytes, hex. */
export function newAddressKey(): string {
  return randomBytes(32).toString("hex");
}

/**
 * What the database holds instead of an address: HMAC-SHA256 with the day's key, cut to
 * 16 bytes (32 hex characters). The same address gives a different value once the key changes.
 */
export function hashAddress(dayKey: string, address: string): string {
  return createHmac("sha256", dayKey).update(address).digest("hex").slice(0, 32);
}

/** "2026-12-21": the demo day `now` falls in (a day runs from 03:00 UTC to 03:00 UTC). */
export function demoDay(now: Date): string {
  return new Date(now.getTime() - DEMO_DAY_STARTS_AT_UTC_HOUR * 3_600_000)
    .toISOString()
    .slice(0, 10);
}

/** A copy last used at or before this moment is unused (it goes at the next cleanup). */
export function visitorIdleCutoff(now: Date): Date {
  return new Date(now.getTime() - VISITOR_IDLE_MS);
}

export type VisitorLimitDecision =
  | { ok: true }
  | { ok: false; status: 429 | 503; error: string };

/**
 * May one more copy be made? `newFromAddress` counts copies made from the caller's address
 * (by its hash) in the last hour; `live` counts copies in use (not left, used within a day).
 */
export function visitorLimitDecision(counts: {
  newFromAddress: number;
  live: number;
}): VisitorLimitDecision {
  if (counts.newFromAddress >= VISITOR_LIMITS.newPerAddressPerHour) {
    return { ok: false, status: 429, error: VISITOR_TOO_MANY_NEW_MESSAGE };
  }
  if (counts.live >= VISITOR_LIMITS.liveTotal) {
    return { ok: false, status: 503, error: VISITOR_BUSY_MESSAGE };
  }
  return { ok: true };
}

/** The e-mail of a visitor's copy: never a real address, unique per copy. */
export function visitorEmail(role: DemoRole, visitorRowId: string): string {
  return `${role}-${visitorRowId.replace(/-/g, "").slice(0, 16)}@${DEMO_VISITOR_EMAIL_DOMAIN}`;
}

/** Is it time to note again that this account was used? */
export function visitorTouchDue(lastTouchMs: number | undefined, nowMs: number): boolean {
  return lastTouchMs === undefined || nowMs - lastTouchMs >= VISITOR_TOUCH_MS;
}
