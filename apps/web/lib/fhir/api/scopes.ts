// lib/fhir/api/scopes.ts
//
// SMART scope language for the read-only API (S3, RD16). Pure.
//
// Accepted: `system/<Type>.<perms>` and `system/*.<perms>`, v2 perms an in-order subset of
// `cruds` (only `r` and `s` are ever granted) or v1 `read` / `*` (both mean read + search).
// Dropped, never widened: write-only scopes, `?param=` scopes (permission-v2 narrowing, which
// this server doesn't apply), `user/` and `patient/` scopes, unknown types, anything else.
// Granted = asked ∩ the client's registered types. `*` is expanded to the client's types, so the
// answer never claims more than the client has.

import { API_RESOURCE_TYPES, type ApiPermission, type ApiResourceType, type ApiScope, type GrantedScopes } from "./types";

const TYPES = new Set<string>(API_RESOURCE_TYPES);
const V2_PERMS = /^c?r?u?d?s?$/;

/** One requested scope as understood, or null when it is dropped. */
export function parseScope(raw: string): ApiScope | null {
  const m = /^system\/([A-Za-z]+|\*)\.([A-Za-z*]+)$/.exec(raw.trim());
  if (!m) return null;
  const [, type, perms] = m;
  if (type !== "*" && !TYPES.has(type)) return null;
  if (perms === "read" || perms === "*") {
    return { type: type as ApiResourceType | "*", permissions: ["r", "s"], version: 1 };
  }
  if (perms === "write" || !V2_PERMS.test(perms) || perms.length === 0) return null;
  const permissions: ApiPermission[] = [];
  if (perms.includes("r")) permissions.push("r");
  if (perms.includes("s")) permissions.push("s");
  if (!permissions.length) return null;
  return { type: type as ApiResourceType | "*", permissions, version: 2 };
}

/** Text of one scope in the words it was granted in. */
export function scopeText(scope: ApiScope): string {
  if (scope.version === 1) return `system/${scope.type}.read`;
  return `system/${scope.type}.${scope.permissions.join("")}`;
}

/**
 * What a token request gets: the requested scopes intersected with the client's types, merged per
 * type, in the order first asked. Null when nothing is left (the token route answers
 * `invalid_scope`).
 */
export function grantScopes(requested: string, clientTypes: readonly string[]): GrantedScopes | null {
  const allowed = API_RESOURCE_TYPES.filter((t) => clientTypes.includes(t));
  const byType = new Map<ApiResourceType, { perms: Set<ApiPermission>; v1: boolean; v2: boolean }>();
  for (const raw of requested.split(/\s+/).filter(Boolean)) {
    const scope = parseScope(raw);
    if (!scope) continue;
    const types = scope.type === "*" ? allowed : allowed.includes(scope.type) ? [scope.type] : [];
    for (const type of types) {
      const entry = byType.get(type) ?? { perms: new Set<ApiPermission>(), v1: false, v2: false };
      for (const p of scope.permissions) entry.perms.add(p);
      if (scope.version === 1) entry.v1 = true;
      else entry.v2 = true;
      byType.set(type, entry);
    }
  }
  if (byType.size === 0) return null;
  const scopes: ApiScope[] = [];
  for (const [type, entry] of byType) {
    const permissions = (["r", "s"] as const).filter((p) => entry.perms.has(p));
    // v1 words only when the client asked in v1 alone (S3: answer in the words asked).
    const version: 1 | 2 = entry.v1 && !entry.v2 ? 1 : 2;
    scopes.push({ type, permissions: version === 1 ? ["r", "s"] : permissions, version });
  }
  return { scopes, text: scopes.map(scopeText).join(" ") };
}

/** Reads a stored grant (`fhir_api_tokens.scopes`) back. Unknown parts are ignored. */
export function parseGranted(text: string): ApiScope[] {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map(parseScope)
    .filter((s): s is ApiScope => s !== null && s.type !== "*");
}

/**
 * Whether a token may do `permission` on `type` now: granted on the token AND still on the
 * client row (an admin may have narrowed it since; RD3).
 */
export function allows(
  granted: readonly ApiScope[],
  clientTypes: readonly string[],
  type: string,
  permission: ApiPermission,
): boolean {
  if (!clientTypes.includes(type)) return false;
  return granted.some((s) => s.type === type && s.permissions.includes(permission));
}

/** Types a token may read now (for `_type` defaults and the capability check of a kick-off). */
export function readableTypes(granted: readonly ApiScope[], clientTypes: readonly string[]): ApiResourceType[] {
  return API_RESOURCE_TYPES.filter((t) => allows(granted, clientTypes, t, "r"));
}

/** `scopes_supported` for discovery: the wildcard and one entry per type, v2 words. */
export function supportedScopes(): string[] {
  return ["system/*.rs", ...API_RESOURCE_TYPES.map((t) => `system/${t}.rs`)];
}
