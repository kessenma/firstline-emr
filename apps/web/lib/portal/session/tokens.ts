// apps/web/lib/portal/session/tokens.ts
//
// The pure pieces of portal sign-in (docs/features/patient-portal/contract.md → Session cookie,
// Tables): random tokens, their SHA-256 hashes (the only form the database keeps), pairing codes
// and the device label the bot shows in "Sign in on <device>?". No database, no clock.

import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { PAIRING_CODE_LENGTH } from "@firstline/shared/patient-portal";

/** 32 random bytes, base64url: 43 characters. */
const TOKEN_BYTES = 32;

/** A new cookie value, link token or browser secret. */
export function newToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** SHA-256 hex of a token: what the database stores and looks up. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Whether a value looks like one of our tokens (base64url, 40-64 characters). Anything else is
 * refused before a query is made.
 */
export function isTokenShape(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{40,64}$/.test(value);
}

/** Compares two SHA-256 hex strings in constant time. */
export function sameHash(a: string, b: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(a) || !/^[0-9a-f]{64}$/.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

/** Six digits from a CSPRNG, leading zeros kept. */
export function drawPairingCode(): string {
  return String(randomInt(0, 10 ** PAIRING_CODE_LENGTH)).padStart(PAIRING_CODE_LENGTH, "0");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** A Telegram chat id as the bot sends it: a decimal string (negative for groups). */
export function isChatId(value: unknown): value is string {
  return typeof value === "string" && /^-?[0-9]{1,20}$/.test(value);
}

// ── Device label ────────────────────────────────────────────────────────────────────────────

const BROWSERS: [RegExp, string][] = [
  [/\bEdg(?:e|A|iOS)?\//, "Edge"],
  [/\b(?:OPR|Opera)\//, "Opera"],
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\b(?:Firefox|FxiOS)\//, "Firefox"],
  [/\b(?:Chrome|CriOS)\//, "Chrome"],
  [/\bVersion\/[\d.]+.*\bSafari\//, "Safari"],
];

const SYSTEMS: [RegExp, string][] = [
  [/\b(?:iPhone|iPod)\b/, "iPhone"],
  [/\biPad\b/, "iPad"],
  [/\bAndroid\b/, "Android"],
  [/\bWindows\b/, "Windows"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\bMac OS X\b|\bMacintosh\b/, "Mac"],
  [/\bLinux\b/, "Linux"],
];

/**
 * A short, language-neutral name for the browser that started a sign-in, from its User-Agent:
 * "Chrome · Windows", "Safari · iPhone". Only well-known names are ever returned (never the raw
 * header), so the label the bot shows can't carry text a page chose. Unknown parts are left
 * out; nothing known at all gives "Web browser".
 */
export function deviceLabelFromUserAgent(userAgent: string | null | undefined): string {
  const ua = typeof userAgent === "string" ? userAgent.slice(0, 512) : "";
  const browser = BROWSERS.find(([re]) => re.test(ua))?.[1] ?? null;
  const system = SYSTEMS.find(([re]) => re.test(ua))?.[1] ?? null;
  const label = [browser, system].filter(Boolean).join(" · ");
  return label || "Web browser";
}
