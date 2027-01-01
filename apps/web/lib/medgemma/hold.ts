// apps/web/lib/medgemma/hold.ts
//
// The update's hold (docs/features/medgemma/README.md, Builds and the model). Before it builds,
// a deploy asks the web app to hold suggestions (POST /api/medgemma/hold with the deploy token,
// MEDGEMMA_HOLD_TOKEN, for at most 30 minutes). A batch asks before every patient and pauses
// while a hold stands. The hold is kept in the settings row with the commit of the process that
// took it, and it ends when its time runs out or when a process of ANOTHER commit reads it (the
// new version is up), so a failed build can't pause suggestions for longer than 30 minutes.
// Pure; the database side is holdStore.ts.
import { createHash, timingSafeEqual } from "node:crypto";
import { cliInfo } from "@/lib/cli/info";

export interface HoldFields {
  holdUntil: Date | null;
  holdReason: string | null;
  holdCommit: string | null;
}

export type HoldState = { held: true; until: Date; reason: string } | { held: false; ended: "none" | "time" | "new_version" };

/** This process's short commit: SOURCE_COMMIT (Coolify), else the image's build commit. */
export function processCommit(env: Record<string, string | undefined> = process.env): string | null {
  return cliInfo(env).commit;
}

export function holdState(s: HoldFields, now: Date, commit: string | null): HoldState {
  if (!s.holdUntil) return { held: false, ended: "none" };
  if ((s.holdCommit ?? null) !== (commit ?? null)) return { held: false, ended: "new_version" };
  if (now.getTime() >= s.holdUntil.getTime()) return { held: false, ended: "time" };
  return { held: true, until: s.holdUntil, reason: s.holdReason ?? "update" };
}

// ── The deploy token ────────────────────────────────────────────────────────────────────────

/** A server without MEDGEMMA_HOLD_TOKEN has no hold route (it answers 404). */
export function holdTokenConfigured(configured: string | undefined = process.env.MEDGEMMA_HOLD_TOKEN): boolean {
  return (configured ?? "").trim() !== "";
}

/** True when `authorization` is "Bearer <MEDGEMMA_HOLD_TOKEN>". Compared in constant time. */
export function holdTokenMatches(authorization: string | null | undefined, configured: string | undefined = process.env.MEDGEMMA_HOLD_TOKEN): boolean {
  const expected = (configured ?? "").trim();
  if (expected === "" || !authorization) return false;
  const m = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  if (!m) return false;
  // Hashed first so both sides have the same length, whatever was sent.
  const a = createHash("sha256").update(m[1].trim()).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

// ── Wrong tokens, per address (like the setup code: in memory, reset on restart) ───────────

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;
const failures = new Map<string, { count: number; since: number }>();

export function holdRateLimited(key: string, now: number = Date.now()): boolean {
  const f = failures.get(key);
  if (!f) return false;
  if (now - f.since > WINDOW_MS) {
    failures.delete(key);
    return false;
  }
  return f.count >= MAX_FAILURES;
}

export function recordHoldFailure(key: string, now: number = Date.now()): void {
  const f = failures.get(key);
  if (!f || now - f.since > WINDOW_MS) failures.set(key, { count: 1, since: now });
  else f.count += 1;
}

/** Test hook. */
export function _resetHoldFailures(): void {
  failures.clear();
}
