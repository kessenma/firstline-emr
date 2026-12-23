// Docs: https://docs.firstline.care/self-hosting/quick-install/
// apps/web/lib/setup/setupCode.ts
// One-time setup code for a brand-new server.
//
// The first account on an empty database becomes the admin. When
// FIRSTLINE_SETUP_CODE is set (the installer generates it), creating that
// first account or importing a backup also needs the code, so a stranger who
// finds the empty server first can't take it over. Once any user exists the
// code is ignored. Servers without the variable behave as before.

import crypto from "crypto";

export const SETUP_CODE_STORAGE_KEY = "firstline-setup-code";

export function configuredSetupCode(): string | null {
  const v = (process.env.FIRSTLINE_SETUP_CODE ?? "").trim();
  return v === "" ? null : v;
}

export function setupCodeRequired(): boolean {
  return configuredSetupCode() !== null;
}

function normalize(code: string): string {
  // People copy codes with spaces or dashes; compare without them.
  return code.replace(/[\s-]/g, "");
}

export function setupCodeMatches(provided: unknown): boolean {
  const expected = configuredSetupCode();
  if (expected === null) return true;
  if (typeof provided !== "string" || provided.trim() === "") return false;
  const a = crypto.createHash("sha256").update(normalize(provided)).digest();
  const b = crypto.createHash("sha256").update(normalize(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

// Failed attempts per client, kept in memory. Enough to stop guessing on a
// brand-new server; it resets on restart, which is fine for a one-time code.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;
const failures = new Map<string, { count: number; since: number }>();

export function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
}

export function isRateLimited(key: string, now = Date.now()): boolean {
  const f = failures.get(key);
  if (!f) return false;
  if (now - f.since > WINDOW_MS) {
    failures.delete(key);
    return false;
  }
  return f.count >= MAX_FAILURES;
}

export function recordFailure(key: string, now = Date.now()): void {
  const f = failures.get(key);
  if (!f || now - f.since > WINDOW_MS) failures.set(key, { count: 1, since: now });
  else f.count += 1;
}

export type SetupCodeCheck = { ok: true } | { ok: false; status: 403 | 429; message: string };

/** For routes that act on an empty database: checks the code and the rate limit. */
export function checkSetupCode(req: Request, provided: unknown): SetupCodeCheck {
  if (!setupCodeRequired()) return { ok: true };
  const key = clientKey(req);
  if (isRateLimited(key)) {
    return { ok: false, status: 429, message: "Too many wrong setup codes. Try again in 15 minutes." };
  }
  if (!setupCodeMatches(provided)) {
    recordFailure(key);
    return {
      ok: false,
      status: 403,
      message: "This server needs its setup code. It was shown at the end of the install.",
    };
  }
  return { ok: true };
}

/** Test hook. */
export function _resetSetupCodeFailures(): void {
  failures.clear();
}
