// Docs: https://docs.firstline.care/openemr/api/
// lib/fhir/api/router.ts
//
// Path + method → what a request to `/api/fhir/*` is (RD1). Pure: no auth, no database. The
// catch-all route answers 404 for `unknown` and 405 for `not_allowed`.

import { API_RESOURCE_TYPES, type ApiResourceType, type ExportLevel } from "./types";

export type RouteKind =
  | "token"
  | "discovery"
  | "metadata"
  | "read"
  | "search"
  | "export"
  | "status"
  | "cancel"
  | "file";

export type ApiRoute =
  | { kind: "token" }
  | { kind: "discovery" }
  | { kind: "metadata" }
  | { kind: "read"; type: ApiResourceType; id: string }
  | { kind: "search"; type: ApiResourceType }
  | { kind: "export"; level: ExportLevel; group?: string }
  | { kind: "status"; job: string }
  | { kind: "cancel"; job: string }
  | { kind: "file"; job: string; file: string }
  | { kind: "not_allowed"; allow: string[] }
  | { kind: "unknown" };

const TYPES = new Set<string>(API_RESOURCE_TYPES);
/** FHIR logical id (R4 `id` datatype). */
const FHIR_ID = /^[A-Za-z0-9\-.]{1,64}$/;
const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** `<Type>.ndjson`, `deleted.ndjson`, `errors.ndjson`. */
const FILE_NAME = /^[A-Za-z]{1,64}\.ndjson$/;

function method(m: string, allowed: string, route: ApiRoute): ApiRoute {
  return m === allowed ? route : { kind: "not_allowed", allow: [allowed] };
}

/**
 * `segments` are the path parts after `/api/fhir` (as Next's catch-all gives them, decoded).
 * Trailing empty parts (a trailing slash) are ignored.
 */
export function routeApiRequest(httpMethod: string, segments: readonly string[]): ApiRoute {
  const m = httpMethod.toUpperCase() === "HEAD" ? "GET" : httpMethod.toUpperCase();
  const s = segments.filter((p, i) => p !== "" || i < segments.length - 1);
  const [a, b, c, ...rest] = s;
  if (rest.length) return { kind: "unknown" };

  if (a === "auth" && b === "token" && c === undefined) return method(m, "POST", { kind: "token" });
  if (a === ".well-known" && b === "smart-configuration" && c === undefined) {
    return method(m, "GET", { kind: "discovery" });
  }
  if (a === "metadata" && b === undefined) return method(m, "GET", { kind: "metadata" });
  if (a === "$export" && b === undefined) return method(m, "GET", { kind: "export", level: "system" });

  if (a === "bulk" && b && JOB_ID.test(b)) {
    if (c === undefined) {
      if (m === "GET") return { kind: "status", job: b.toLowerCase() };
      if (m === "DELETE") return { kind: "cancel", job: b.toLowerCase() };
      return { kind: "not_allowed", allow: ["GET", "DELETE"] };
    }
    if (FILE_NAME.test(c)) return method(m, "GET", { kind: "file", job: b.toLowerCase(), file: c });
    return { kind: "unknown" };
  }

  if (!a || !TYPES.has(a)) return { kind: "unknown" };
  const type = a as ApiResourceType;
  if (b === undefined) return method(m, "GET", { kind: "search", type });
  if (b === "$export" && c === undefined && type === "Patient") {
    return method(m, "GET", { kind: "export", level: "patient" });
  }
  if (!FHIR_ID.test(b)) return { kind: "unknown" };
  if (c === undefined) return method(m, "GET", { kind: "read", type, id: b });
  if (c === "$export" && type === "Group") return method(m, "GET", { kind: "export", level: "group", group: b });
  return { kind: "unknown" };
}

/** The usage interaction a route counts as (RD13); null for the open discovery routes. */
export function interactionOf(route: ApiRoute): "token" | "read" | "search" | "export" | "status" | "file" | null {
  switch (route.kind) {
    case "token":
    case "read":
    case "search":
    case "export":
    case "status":
    case "file":
      return route.kind;
    case "cancel":
      return "status";
    default:
      return null;
  }
}
