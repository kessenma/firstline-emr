// lib/fhir/api/paging.ts
//
// Pure pieces of FHIR search for the read-only API (RD10, RD11): `_lastUpdated` values, keyset
// cursors bound to their query, and `searchset` Bundles. No database.

import { createHash } from "node:crypto";
import type { Bundle, BundleEntry, BundleLink, FhirResource, OperationOutcome } from "fhir/r4";

// ── _lastUpdated (RD10) ──

/** A time range `[start, end)` in epoch ms. */
export interface TimeRange {
  start: number;
  end: number;
}

const DATE_VALUE =
  /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2}))?)?)?$/;

/**
 * The range a FHIR date/dateTime search value covers, by its precision (FHIR R4 search → date):
 * `2026` is the whole year, `2026-12-01` the whole day (UTC), `2026-12-01T10:00:00Z` that second.
 * Null when it isn't a valid value (a time needs a zone).
 */
export function dateValueRange(raw: string): TimeRange | null {
  const m = DATE_VALUE.exec(raw);
  if (!m) return null;
  const [, y, mo, d, hh, mi, ss, frac, zone] = m;
  const year = Number(y);
  const month = mo ? Number(mo) : 1;
  const day = d ? Number(d) : 1;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (new Date(Date.UTC(year, month - 1, day)).getUTCDate() !== day) return null;
  if (!hh) {
    const start = Date.UTC(year, month - 1, day);
    const end = !mo ? Date.UTC(year + 1, 0, 1) : !d ? Date.UTC(year, month, 1) : Date.UTC(year, month - 1, day + 1);
    return { start, end };
  }
  const hour = Number(hh);
  const minute = Number(mi);
  const second = ss ? Number(ss) : 0;
  if (hour > 23 || minute > 59 || second > 59) return null;
  let offsetMin = 0;
  if (zone && zone !== "Z") {
    const sign = zone.startsWith("-") ? -1 : 1;
    offsetMin = sign * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(4, 6)));
  }
  const base = Date.UTC(year, month - 1, day, hour, minute, second) - offsetMin * 60_000;
  if (!ss) return { start: base, end: base + 60_000 };
  if (!frac) return { start: base, end: base + 1000 };
  // Milliseconds are the finest step a lastUpdated carries; digits beyond them are ignored.
  const digits = frac.slice(0, 3);
  const step = 10 ** (3 - digits.length);
  const start = base + Number(digits) * step;
  return { start, end: start + step };
}

/** Bounds of the matching `meta.lastUpdated` values: `lower ≤ t < upper` (either open). */
export interface TimeBounds {
  lower?: number;
  upper?: number;
}

/**
 * One `_lastUpdated` value (`gt`, `ge`, `lt`, `le`, `eq` or no prefix = `eq`) as bounds; null
 * when the prefix or value isn't supported.
 */
export function lastUpdatedBounds(raw: string): TimeBounds | null {
  const m = /^(eq|gt|ge|lt|le)?(.+)$/.exec(raw);
  if (!m) return null;
  const range = dateValueRange(m[2]);
  if (!range) return null;
  switch (m[1] ?? "eq") {
    case "eq":
      return { lower: range.start, upper: range.end };
    case "gt":
      return { lower: range.end };
    case "ge":
      return { lower: range.start };
    case "lt":
      return { upper: range.start };
    case "le":
      return { upper: range.end };
    default:
      return null;
  }
}

/** Several `_lastUpdated` values are ANDed: the tightest bounds. */
export function combineBounds(all: readonly TimeBounds[]): TimeBounds {
  const out: TimeBounds = {};
  for (const b of all) {
    if (b.lower !== undefined) out.lower = out.lower === undefined ? b.lower : Math.max(out.lower, b.lower);
    if (b.upper !== undefined) out.upper = out.upper === undefined ? b.upper : Math.min(out.upper, b.upper);
  }
  return out;
}

export function boundsEmpty(b: TimeBounds): boolean {
  return b.lower !== undefined && b.upper !== undefined && b.lower >= b.upper;
}

/**
 * The database window for the bounds (a superset; ApiFilter's `since` is exclusive, `until`
 * inclusive), refined exactly by `withinBounds` on `meta.lastUpdated`.
 */
export function boundsWindow(b: TimeBounds): { since?: Date; until?: Date } {
  const out: { since?: Date; until?: Date } = {};
  if (b.lower !== undefined) out.since = new Date(b.lower - 1);
  if (b.upper !== undefined) out.until = new Date(b.upper);
  return out;
}

/** Whether a resource's `meta.lastUpdated` is within the bounds (none = only unbounded). */
export function withinBounds(resource: { meta?: { lastUpdated?: string } }, b: TimeBounds): boolean {
  if (b.lower === undefined && b.upper === undefined) return true;
  const raw = resource.meta?.lastUpdated;
  const t = raw ? Date.parse(raw) : NaN;
  if (Number.isNaN(t)) return false;
  if (b.lower !== undefined && t < b.lower) return false;
  if (b.upper !== undefined && t >= b.upper) return false;
  return true;
}

// ── Cursors (RD11) ──

/**
 * Where the next page starts: source index (and its name, checked on use), the last row read in
 * full (`a`), and a row read in part (`p`, of which `o` resources were sent). For `_id` searches,
 * `i` is the offset into the id list. `h` binds the cursor to its query.
 */
export interface SearchCursor {
  h: string;
  s?: number;
  n?: string;
  a?: string | null;
  p?: string | null;
  o?: number;
  i?: number;
}

/**
 * Hash of what a search asks for: the client, the type and every parameter except paging ones,
 * order-independent. A cursor made for one query is refused with another.
 */
export function queryHash(clientId: string, type: string, params: URLSearchParams): string {
  const parts = [...params.entries()]
    .filter(([k]) => k !== "_cursor" && k !== "_count" && k !== "_format")
    .map(([k, v]) => `${k}=${v}`)
    .sort();
  return createHash("sha256").update([clientId, type, ...parts].join("\n")).digest("hex").slice(0, 16);
}

export function encodeCursor(c: SearchCursor): string {
  return Buffer.from(JSON.stringify(c), "utf8").toString("base64url");
}

/** The cursor, or null when it isn't one of ours. */
export function decodeCursor(raw: string): SearchCursor | null {
  if (!/^[A-Za-z0-9_-]{1,2048}$/.test(raw)) return null;
  try {
    const c = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as SearchCursor;
    if (!c || typeof c !== "object" || typeof c.h !== "string") return null;
    if (c.s !== undefined && (!Number.isInteger(c.s) || c.s < 0)) return null;
    if (c.o !== undefined && (!Number.isInteger(c.o) || c.o < 0)) return null;
    if (c.i !== undefined && (!Number.isInteger(c.i) || c.i < 0)) return null;
    for (const k of ["a", "p", "n"] as const) {
      if (c[k] !== undefined && c[k] !== null && typeof c[k] !== "string") return null;
    }
    return c;
  } catch {
    return null;
  }
}

// ── Bundles ──

/** `<base>/<Type>?<params>` with `_cursor` replaced (or removed when null). */
export function searchUrl(fhirBase: string, type: string, params: URLSearchParams, cursor: string | null): string {
  const next = new URLSearchParams();
  for (const [k, v] of params.entries()) if (k !== "_cursor") next.append(k, v);
  if (cursor) next.append("_cursor", cursor);
  const q = next.toString();
  return `${fhirBase.replace(/\/+$/, "")}/${type}${q ? `?${q}` : ""}`;
}

export function searchsetBundle(args: {
  fhirBase: string;
  self: string;
  next: string | null;
  resources: readonly FhirResource[];
  outcome?: OperationOutcome | null;
}): Bundle {
  const base = args.fhirBase.replace(/\/+$/, "");
  const link: BundleLink[] = [{ relation: "self", url: args.self }];
  if (args.next) link.push({ relation: "next", url: args.next });
  const entry: BundleEntry[] = args.resources.map((resource) => ({
    fullUrl: `${base}/${resource.resourceType}/${resource.id}`,
    resource,
    search: { mode: "match" },
  }));
  if (args.outcome) entry.push({ resource: args.outcome, search: { mode: "outcome" } });
  return { resourceType: "Bundle", type: "searchset", link, entry };
}
