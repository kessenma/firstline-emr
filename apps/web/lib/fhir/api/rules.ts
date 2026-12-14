// lib/fhir/api/rules.ts
//
// Pure rules of the read-only FHIR API (Phase 7): rate-limit math (RD12), token and assertion
// lifetimes (RD3, RD5), the `_since`/`_until` window and `transactionTime` (RD10, RD22), which
// deletion records a client may see (RD19), and the shapes of the `deleted` file and the bulk
// manifest (S6, S9). No database, no clock read: callers pass `now`.

import type { BulkFileItem, BulkManifest, DeletedBundle } from "./api";
import {
  ASSERTION_MAX_S,
  CLOCK_LEEWAY_S,
  DELETED_PER_BUNDLE,
  DELETION_KEEP_DAYS,
  PAGE_DEFAULT,
  PAGE_MAX,
  POLL_MIN_S,
  RATE_BURST,
  RATE_PER_MIN,
  TOKEN_RATE_PER_MIN,
  TOKEN_TTL_S,
  TRANSACTION_OVERLAP_MS,
} from "./constants";
import type { DeletedResource, DeletionRecord, ExportLevel, PatientScope } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

// ── Rate limits (RD12) ──

export interface RateState {
  /** Requests left in the bucket (may be fractional). */
  tokens: number;
  /** When `tokens` was last counted; null = never (a full bucket). */
  at: Date | null;
}

export interface RateDecision {
  allowed: boolean;
  /** The state to store. */
  state: RateState;
  /** Seconds until one request is available again (only when refused). */
  retryAfterS?: number;
}

/**
 * Takes one request from a client's bucket: refilled at `perMin` a minute since `at`, never above
 * `burst`. The route does the same arithmetic in one `UPDATE … RETURNING`; this is the reference
 * the SQL is tested against.
 */
export function takeRequest(
  state: RateState,
  now: Date,
  limits: { perMin: number; burst: number } = { perMin: RATE_PER_MIN, burst: RATE_BURST },
): RateDecision {
  const perMs = limits.perMin / 60_000;
  const elapsed = state.at ? Math.max(0, now.getTime() - state.at.getTime()) : Infinity;
  const available = Math.min(limits.burst, state.tokens + elapsed * perMs);
  if (available >= 1) {
    return { allowed: true, state: { tokens: available - 1, at: now } };
  }
  const retryAfterS = Math.max(1, Math.ceil((1 - available) / perMs / 1000));
  return { allowed: false, state: { tokens: available, at: now }, retryAfterS };
}

/** Token route budget: tokens issued to this client in the last minute (Q137). */
export function tokenRequestAllowed(issuedLastMinute: number): boolean {
  return issuedLastMinute < TOKEN_RATE_PER_MIN;
}

/** A status poll sooner than POLL_MIN_S after the previous one gets 429 (RD12, S6). */
export function pollTooSoon(lastPollAt: Date | null, now: Date): boolean {
  return !!lastPollAt && now.getTime() - lastPollAt.getTime() < POLL_MIN_S * 1000;
}

// ── Tokens and assertions (RD3, RD5) ──

export function tokenExpiresAt(now: Date): Date {
  return new Date(now.getTime() + TOKEN_TTL_S * 1000);
}

export function tokenIsLive(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() > now.getTime();
}

export type AssertionTimeProblem = "expired" | "too_far" | "not_yet";

/**
 * Checks an assertion's `exp` (and `nbf`/`iat` when present) against `now` with CLOCK_LEEWAY_S
 * for the other server's clock. `exp` must be in the future and at most ASSERTION_MAX_S ahead.
 */
export function assertionTimeProblem(
  claims: { exp?: unknown; nbf?: unknown; iat?: unknown },
  now: Date,
): AssertionTimeProblem | null {
  const t = now.getTime() / 1000;
  if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp)) return "expired";
  if (claims.exp <= t - CLOCK_LEEWAY_S) return "expired";
  if (claims.exp > t + ASSERTION_MAX_S + CLOCK_LEEWAY_S) return "too_far";
  if (typeof claims.nbf === "number" && claims.nbf > t + CLOCK_LEEWAY_S) return "not_yet";
  if (typeof claims.iat === "number" && claims.iat > t + CLOCK_LEEWAY_S) return "not_yet";
  return null;
}

/** How long a used `jti` must be kept: until its assertion could no longer be accepted. */
export function assertionKeepUntil(exp: number): Date {
  return new Date((exp + CLOCK_LEEWAY_S) * 1000);
}

// ── Paging ──

/** `_count` → page size: default PAGE_DEFAULT, at most PAGE_MAX; null when not a number ≥ 0. */
export function pageSize(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === "") return PAGE_DEFAULT;
  if (!/^\d+$/.test(raw)) return null;
  return Math.min(PAGE_MAX, Number(raw));
}

/** `Prefer: handling=lenient` (S5): unknown parameters are ignored instead of refused. */
export function preferLenient(prefer: string | null | undefined): boolean {
  if (!prefer) return false;
  return prefer
    .split(",")
    .map((p) => p.trim().toLowerCase().replace(/\s+/g, ""))
    .includes("handling=lenient");
}

// ── Time window (RD10, RD22) ──

/**
 * A FHIR `instant` (`_since`, `_until`): date, time and zone are required. Returns null when it
 * isn't one.
 */
export function parseInstant(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const m = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.exec(raw);
  if (!m) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** `transactionTime` of an export kicked off at `kickoff` (RD10). */
export function transactionTimeFor(kickoff: Date): Date {
  return new Date(kickoff.getTime() - TRANSACTION_OVERLAP_MS);
}

/** Deletion records are complete from this time on (older ones were swept, RD22). */
export function deletionsKeptFrom(now: Date): Date {
  return new Date(now.getTime() - DELETION_KEEP_DAYS * DAY_MS);
}

export interface ExportWindow {
  transactionTime: Date;
  since: Date | null;
  /** Rows changed after `until` are left for the next export. */
  until: Date;
  /** False when `_since` reaches back past the kept deletion records (information line). */
  deletionsComplete: boolean;
  /** False when `_since` is before the last backup restore: everything is exported (RD10). */
  sinceHonoured: boolean;
}

/**
 * The time window of a kick-off. `until` defaults to `transactionTime` and is never later; a
 * `_since` before the last restore is dropped (everything is sent, with a note).
 */
export function exportWindow(args: {
  kickoff: Date;
  since?: Date | null;
  until?: Date | null;
  lastRestoreAt?: Date | null;
}): ExportWindow {
  const transactionTime = transactionTimeFor(args.kickoff);
  const until = args.until && args.until.getTime() < transactionTime.getTime() ? args.until : transactionTime;
  let since = args.since ?? null;
  let sinceHonoured = true;
  if (since && args.lastRestoreAt && since.getTime() < args.lastRestoreAt.getTime()) {
    since = null;
    sinceHonoured = false;
  }
  const deletionsComplete = !since || since.getTime() >= deletionsKeptFrom(args.kickoff).getTime();
  return { transactionTime, since, until, deletionsComplete, sinceHonoured };
}

// ── Deletions a client may see (RD19) ──

export interface DeletionView {
  patientScope: PatientScope;
  /** The client's missions (patientScope "missions"). */
  missionIds: readonly string[];
  level: ExportLevel;
  /** The mission of a Group export. */
  group?: string;
  /** Requested ∩ granted types. */
  types: readonly string[];
  since: Date;
  until: Date;
}

/** Whether one deletion record goes into an export's `deleted` file. */
export function deletionVisible(record: DeletedResource & { deletedAt: Date }, view: DeletionView): boolean {
  const t = record.deletedAt.getTime();
  if (t <= view.since.getTime() || t > view.until.getTime()) return false;
  if (!view.types.includes(record.resourceType)) return false;
  if (view.level === "patient" && !record.patientId) return false;
  if (view.level === "group") {
    if (!view.group || record.missionId !== view.group) return false;
    // A Group export carries its patients' records only (RD21).
    if (!record.patientId) return false;
  }
  if (view.patientScope === "missions") {
    if (!record.missionId || !view.missionIds.includes(record.missionId)) return false;
  }
  return true;
}

/** `<Type>/<id>`, the key used to dedupe and to compare with the output. */
export function resourceKey(r: { resourceType: string; resourceId: string }): string {
  return `${r.resourceType}/${r.resourceId}`;
}

/**
 * The `deleted` file's lines (S9): `transaction` Bundles of up to DELETED_PER_BUNDLE DELETE
 * entries, each type/id once, leaving out ids that are in this export's output (a restore brought
 * them back; S9 forbids both). Records in `deleted_at` order.
 */
export function deletedBundles(
  records: ReadonlyArray<Pick<DeletionRecord, "resourceType" | "resourceId">>,
  opts: { inOutput?: (key: string) => boolean; now: Date },
): DeletedBundle[] {
  const seen = new Set<string>();
  const entries: DeletedBundle["entry"] = [];
  for (const r of records) {
    const key = resourceKey(r);
    if (seen.has(key)) continue;
    seen.add(key);
    if (opts.inOutput?.(key)) continue;
    entries.push({ request: { method: "DELETE", url: key } });
  }
  const bundles: DeletedBundle[] = [];
  for (let i = 0; i < entries.length; i += DELETED_PER_BUNDLE) {
    bundles.push({
      resourceType: "Bundle",
      type: "transaction",
      meta: { lastUpdated: opts.now.toISOString() },
      entry: entries.slice(i, i + DELETED_PER_BUNDLE),
    });
  }
  return bundles;
}

// ── Manifest (S6, S7, S9) ──

/** URL of one of a job's files: `<base>/bulk/<job>/<name>`. */
export function bulkFileUrl(fhirBase: string, jobId: string, name: string): string {
  return `${fhirBase.replace(/\/+$/, "")}/bulk/${encodeURIComponent(jobId)}/${encodeURIComponent(name)}`;
}

/** Status URL of a job (the kick-off's `Content-Location`). */
export function bulkStatusUrl(fhirBase: string, jobId: string): string {
  return `${fhirBase.replace(/\/+$/, "")}/bulk/${encodeURIComponent(jobId)}`;
}

export const DELETED_FILE_NAME = "deleted.ndjson";
export const ERROR_FILE_NAME = "errors.ndjson";

/**
 * The finished export's manifest. `deleted` only when the export had `_since` (S9: MAY omit
 * otherwise); an empty array when nothing was deleted.
 */
export function buildManifest(args: {
  fhirBase: string;
  jobId: string;
  transactionTime: Date;
  request: string;
  files: ReadonlyArray<{ resourceType: string; lines: number }>;
  hadSince: boolean;
  deletedLines: number;
  errorLines: number;
}): BulkManifest {
  const output: BulkFileItem[] = args.files
    .filter((f) => f.lines > 0)
    .map((f) => ({
      type: f.resourceType,
      url: bulkFileUrl(args.fhirBase, args.jobId, `${f.resourceType}.ndjson`),
      count: f.lines,
    }));
  const manifest: BulkManifest = {
    transactionTime: args.transactionTime.toISOString(),
    request: args.request,
    requiresAccessToken: true,
    output,
    error: args.errorLines
      ? [{ type: "OperationOutcome", url: bulkFileUrl(args.fhirBase, args.jobId, ERROR_FILE_NAME), count: args.errorLines }]
      : [],
  };
  if (args.hadSince) {
    manifest.deleted = args.deletedLines
      ? [{ type: "Bundle", url: bulkFileUrl(args.fhirBase, args.jobId, DELETED_FILE_NAME), count: args.deletedLines }]
      : [];
  }
  return manifest;
}

// ── Usage (RD13) ──

/** The hour a usage row counts in (UTC, floored). */
export function usageHour(now: Date): Date {
  const d = new Date(now.getTime());
  d.setUTCMinutes(0, 0, 0);
  return d;
}
