// apps/web/lib/sessions/rules.ts
//
// The parts of staff sessions that need no database: the kinds, the end
// reasons, how long a session lasts today, how often activity is written, and
// what is kept of the device and address a sign-in came from.
// Plan: docs/features/sessions/plan.md (D1, D4, D9, D12, Phase 0).

/** Web, phone, and (CLI plan) a command line signed in through the browser. */
export const STAFF_SESSION_KINDS = ["web", "phone", "cli"] as const;
export type StaffSessionKind = (typeof STAFF_SESSION_KINDS)[number];

/**
 * Why a session ended (plan D12), written once to `end_reason`:
 * - signed_out: signed out on this device,
 * - ended_by_you: ended from another of the person's devices,
 * - ended_by_admin: ended by an admin,
 * - idle: no activity for the idle time (browsers),
 * - max_age: the absolute end passed.
 */
export const STAFF_SESSION_END_REASONS = [
  "signed_out",
  "ended_by_you",
  "ended_by_admin",
  "idle",
  "max_age",
] as const;
export type StaffSessionEndReason = (typeof STAFF_SESSION_END_REASONS)[number];

export function isStaffSessionEndReason(value: unknown): value is StaffSessionEndReason {
  return typeof value === "string" && (STAFF_SESSION_END_REASONS as readonly string[]).includes(value);
}

/**
 * How long a session lasts as long as nothing ends it sooner: the 30 days a
 * session token lasts (lib/sessionToken.ts; rules.test.ts holds the two
 * equal). Browsers get the organization's lengths in Phase 2 of the plan.
 */
export const STAFF_SESSION_DAYS = 30;

export function staffSessionExpiry(now: Date): Date {
  return new Date(now.getTime() + STAFF_SESSION_DAYS * 24 * 60 * 60 * 1000);
}

/** `last_active_at` of one row is written at most this often (plan D4 and F12). */
export const ACTIVITY_NOTE_EVERY_MS = 60 * 1000;

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A value that can be a session id (the `sid` claim): a UUID. */
export function isStaffSessionId(value: unknown): value is string {
  return typeof value === "string" && SESSION_ID.test(value);
}

type Headers =
  | { get(name: string): string | null }
  | Record<string, unknown>
  | null
  | undefined;

function header(headers: Headers, name: string): string | null {
  if (!headers) return null;
  if (typeof (headers as { get?: unknown }).get === "function") {
    return (headers as { get(name: string): string | null }).get(name);
  }
  const value = (headers as Record<string, unknown>)[name];
  return typeof value === "string" ? value : Array.isArray(value) ? value.join(",") : null;
}

/**
 * The client address as the reverse proxy reports it: the last entry of
 * X-Forwarded-For (the one the proxy added), else X-Real-IP. The same rule as
 * signInAddress in lib/signInLimits.ts, without its setting.
 */
export function clientAddress(headers: Headers): string | null {
  const forwarded = (header(headers, "x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const address = forwarded.at(-1) ?? header(headers, "x-real-ip")?.trim() ?? "";
  return address ? address.slice(0, 45) : null;
}

const BROWSERS: [RegExp, string][] = [
  [/\bEdg(e|A|iOS)?\//, "Edge"],
  [/\bOPR\//, "Opera"],
  [/\b(Firefox|FxiOS)\//, "Firefox"],
  [/\b(Chrome|CriOS)\//, "Chrome"],
  [/\bSafari\//, "Safari"],
];

const SYSTEMS: [RegExp, string][] = [
  [/\biPhone\b/, "iPhone"],
  [/\biPad\b/, "iPad"],
  [/\bAndroid\b/, "Android"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\b(Macintosh|Mac OS X)\b/, "Mac"],
  [/\bWindows\b/, "Windows"],
  [/\bLinux\b/, "Linux"],
];

/**
 * A short label for the sessions list ("Safari on Mac", "Firstline on
 * iPhone"), from the User-Agent header. Only these words are kept, never the
 * header itself.
 */
export function deviceLabel(headers: Headers, kind: StaffSessionKind): string | null {
  const agent = header(headers, "user-agent") ?? "";
  if (kind === "phone") {
    if (/\b(iPhone|iOS|CFNetwork|Darwin)\b/.test(agent)) return "Firstline on iPhone";
    if (/\b(Android|okhttp)\b/i.test(agent)) return "Firstline on Android";
    return "Firstline phone app";
  }
  if (!agent) return null;
  const browser = BROWSERS.find(([pattern]) => pattern.test(agent))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(agent))?.[1];
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? (system ? `A browser on ${system}` : "A browser");
}

/**
 * The headers a session row is made from (device label and address), copied
 * out of a sign-in request so nothing else of it (cookies, the body) is kept.
 */
export function signInHeaders(headers: Headers): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const name of ["user-agent", "x-forwarded-for", "x-real-ip"]) {
    const value = header(headers, name);
    if (value) kept[name] = value;
  }
  return kept;
}

/** A data shape number an app stated at sign-in, kept only when it is one. */
export function statedNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 ? value : null;
}
