// lib/fhir/api/version.ts
//
// Version ids and ETags of the read-only API (Kyle, P7-ETAG). Firstline keeps no history, so a
// resource's version is worked out from its last change: `meta.lastUpdated` in milliseconds,
// written in base 36 (`mj3k2x0a`). Every resource the mappers build carries `meta.lastUpdated`
// from its row (or, for a derived one such as a visit's BMI, from the rows it is built from),
// so the version changes whenever the record does. A resource without a change time (the
// Organization of a server with no organization profile yet) gets a version from a hash of its
// content instead, so it still changes when the content does.
//
// Reads send `ETag: W/"<versionId>"` and answer 304 to an `If-None-Match` naming the current one.
// There is no `vread` or `_history`: an old version can't be read back.

import { createHash } from "node:crypto";
import type { FhirResource } from "../types";

type WithMeta = { meta?: { versionId?: string; lastUpdated?: string } & Record<string, unknown> };

/** The version id for a change time (ms since 1970 in base 36), or null for an unreadable time. */
export function versionIdForTime(lastUpdated: string | null | undefined): string | null {
  if (!lastUpdated) return null;
  const t = Date.parse(lastUpdated);
  return Number.isFinite(t) && t >= 0 ? t.toString(36) : null;
}

/** A version from the content (without `meta`), for a resource with no change time. */
export function contentVersionId(resource: object): string {
  const { meta: _meta, ...rest } = resource as WithMeta & Record<string, unknown>;
  const digest = createHash("sha256").update(stableJson(rest)).digest();
  // 64 bits are plenty to tell two versions of one record apart; "h" keeps it apart from times.
  return `h${digest.readBigUInt64BE(0).toString(36)}`;
}

/** JSON with object keys sorted, so the same content always hashes the same. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** The version id a resource gets in the API. */
export function versionIdOf(resource: object): string {
  return versionIdForTime((resource as WithMeta).meta?.lastUpdated) ?? contentVersionId(resource);
}

/** The resource with `meta.versionId` set (first in `meta`); a new object, the input is kept. */
export function withVersionId<T extends object>(resource: T): T {
  const meta = (resource as WithMeta).meta ?? {};
  const { versionId: _old, ...rest } = meta;
  return { ...resource, meta: { versionId: versionIdOf(resource), ...rest } } as T;
}

/** Every resource of a list with its version id. */
export function withVersionIds<T extends FhirResource>(resources: readonly T[]): T[] {
  return resources.map((r) => withVersionId(r));
}

/** The weak ETag for a version id: `W/"<versionId>"`. */
export function etagFor(versionId: string): string {
  return `W/"${versionId}"`;
}

/**
 * Whether an `If-None-Match` header names `versionId` (weak comparison, RFC 9110 §13.1.2), or is
 * `*` (any current version). A malformed header matches nothing, so the full resource is sent.
 */
export function ifNoneMatchHits(header: string | null | undefined, versionId: string): boolean {
  if (!header) return false;
  const value = header.trim();
  if (value === "*") return true;
  for (const part of value.split(",")) {
    const tag = part.trim().replace(/^W\//, "");
    if (tag.length >= 2 && tag.startsWith('"') && tag.endsWith('"') && tag.slice(1, -1) === versionId) return true;
  }
  return false;
}
