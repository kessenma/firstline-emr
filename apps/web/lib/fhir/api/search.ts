// lib/fhir/api/search.ts
//
// `GET /api/fhir/<Type>?…` (RD7, RD10, RD11, RD16, RD20): a `searchset` Bundle of what the file
// export holds, read through the same export sources with the client's patient scope.
//
// Parameters per type are the CapabilityStatement's (capability.ts → SEARCH_PARAMS), plus `_count`
// (default 50, at most 200), `_cursor` (from a `next` link) and `_format` (JSON only). Repeated
// parameters are ANDed, comma-separated values ORed. An unknown parameter, a modifier or an
// unsupported `_lastUpdated` prefix answers 400 naming it, unless `Prefer: handling=lenient`
// (then it is ignored and named in an `outcome` entry). Searches list current records only;
// deletions are followed with `$export?_since` (RD20). Each resource carries `meta.versionId`
// (version.ts), as a read gives it.
//
// Paging is keyset: sources in their export order, each by row id. A cursor holds the source,
// the last row read in full and how many resources of a row read in part were sent, plus a hash
// of the query (another query → 400). Every page applies the client's scope again. Rows added
// behind the cursor while paging appear in later searches, never twice in one walk.

import { sql } from "drizzle-orm";
import { db as appDb } from "@/db";
import type { FhirResource } from "../types";
import type { MapperContext } from "../jobs/types";
import { databaseSources } from "../export/sources";
import type { ExportSource } from "../export/exportAll";
import { isUuid, parseReference } from "../ids";
import { mrnSystem, normalizeServerUrl, OBSERVATION_CATEGORY } from "../systems";
import { SEARCH_PARAMS } from "./capability";
import { apiErrorResponse, FHIR_JSON, operationOutcome } from "./errors";
import type { ApiHandler } from "./handlers";
import { requireApiClient, type GuardDb, type GuardHooks } from "./guard";
import { loadGroups } from "./group";
import {
  boundsEmpty,
  boundsWindow,
  combineBounds,
  decodeCursor,
  encodeCursor,
  lastUpdatedBounds,
  queryHash,
  searchsetBundle,
  searchUrl,
  withinBounds,
  type SearchCursor,
  type TimeBounds,
} from "./paging";
import { resolveResource } from "./resolve";
import { pageSize, preferLenient } from "./rules";
import { mapperContext } from "./read";
import type { ApiFilter, ApiResourceType } from "./types";
import { withVersionIds } from "./version";

/** At most this many `_id` values in one search. */
export const MAX_IDS = 100;
/** Rows read for one page at most; a page may then hold fewer than `_count` and a `next` link. */
export const MAX_ROWS_PER_PAGE = 5_000;

const PAGING = new Set(["_count", "_cursor", "_format"]);
const JSON_FORMATS = new Set(["json", "application/json", "application/fhir+json"]);
export const OBSERVATION_CATEGORIES = ["vital-signs", "laboratory", "social-history"] as const;
/** Observation categories each Observation source can hold (to skip sources). */
const SOURCE_CATEGORIES: Record<string, readonly string[]> = {
  "social-history": ["social-history"],
  "visit-bmi": ["vital-signs"],
  observations: ["vital-signs", "laboratory"],
};

export interface ParsedSearch {
  count: number;
  cursorRaw: string | null;
  cursor: SearchCursor | null;
  /** `_id`: ANDed lists intersected. */
  ids?: string[];
  /** `patient`: patient ids (intersected). */
  patients?: string[];
  /** `category`: each parameter one ORed list of codes; all must match. */
  categories?: string[][];
  /** `identifier` (Patient): record numbers (intersected). */
  mrns?: number[];
  /** `name` (Group). */
  names?: string[];
  bounds: TimeBounds;
  /** Parameters ignored under `Prefer: handling=lenient`. */
  ignored: string[];
}

export type SearchParse = { ok: true; query: ParsedSearch } | { ok: false; code: "bad_request" | "unsupported"; detail: string };

/** A parameter name safe to repeat back in an OperationOutcome (the client's own input). */
function safeName(name: string): string {
  return /^[A-Za-z0-9_:.\-]{1,64}$/.test(name) ? name : "(unreadable name)";
}

function intersect<T>(a: T[] | undefined, b: T[]): T[] {
  return a === undefined ? [...new Set(b)] : a.filter((x) => b.includes(x));
}

/** `Patient/<id>`, `<base>/Patient/<id>` or a bare id → the id (lower case), or null. */
export function patientIdOf(raw: string): string | null | "wrong_type" {
  const value = raw.trim();
  if (isUuid(value)) return value.toLowerCase();
  const ref = parseReference(value);
  if (!ref || ref.resourceType === null) return null;
  if (ref.resourceType !== "Patient") return "wrong_type";
  return isUuid(ref.id) ? ref.id.toLowerCase() : null;
}

/** Pure: reads a search's parameters for `type`. */
export function parseSearch(
  type: ApiResourceType,
  params: URLSearchParams,
  opts: { lenient: boolean; serverUrl: string },
): SearchParse {
  const allowed = new Set(SEARCH_PARAMS[type].map(([name]) => name));
  const q: ParsedSearch = { count: 0, cursorRaw: null, cursor: null, bounds: {}, ignored: [] };
  const bounds: TimeBounds[] = [];
  let countRaw: string | null = null;
  const mrnSys = normalizeServerUrl(mrnSystem(opts.serverUrl));

  for (const [name, rawValue] of params.entries()) {
    const value = rawValue.trim();
    if (!allowed.has(name) && !PAGING.has(name)) {
      if (opts.lenient) {
        if (!q.ignored.includes(safeName(name))) q.ignored.push(safeName(name));
        continue;
      }
      return { ok: false, code: "unsupported", detail: `Unknown or unsupported parameter: ${safeName(name)}.` };
    }
    if (value === "") continue;
    const values = value.split(",").map((v) => v.trim()).filter(Boolean);
    switch (name) {
      case "_count":
        countRaw = value;
        break;
      case "_cursor":
        q.cursorRaw = value;
        break;
      case "_format":
        if (!JSON_FORMATS.has(value.toLowerCase())) {
          return { ok: false, code: "unsupported", detail: "Only JSON is offered (_format)." };
        }
        break;
      case "_lastUpdated": {
        const b = lastUpdatedBounds(value);
        if (!b) return { ok: false, code: "bad_request", detail: "_lastUpdated needs eq, gt, ge, lt or le and a date." };
        bounds.push(b);
        break;
      }
      case "_id":
        q.ids = intersect(q.ids, values.map((v) => v.toLowerCase()));
        break;
      case "patient": {
        const ids: string[] = [];
        for (const v of values) {
          const id = patientIdOf(v);
          if (id === "wrong_type") return { ok: false, code: "bad_request", detail: "patient must name a Patient." };
          if (id) ids.push(id);
        }
        q.patients = intersect(q.patients, ids);
        break;
      }
      case "category": {
        const codes: string[] = [];
        for (const v of values) {
          const bar = v.lastIndexOf("|");
          const system = bar >= 0 ? v.slice(0, bar) : null;
          const code = bar >= 0 ? v.slice(bar + 1) : v;
          if (system !== null && system !== "" && system !== OBSERVATION_CATEGORY) continue;
          codes.push(code);
        }
        q.categories = [...(q.categories ?? []), codes];
        break;
      }
      case "identifier": {
        const mrns: number[] = [];
        for (const v of values) {
          const bar = v.lastIndexOf("|");
          const system = bar >= 0 ? normalizeServerUrl(v.slice(0, bar)) : null;
          const code = bar >= 0 ? v.slice(bar + 1) : v;
          if (system !== null && system !== mrnSys) continue;
          if (/^\d{1,9}$/.test(code)) mrns.push(Number(code));
        }
        q.mrns = intersect(q.mrns, mrns);
        break;
      }
      case "name":
        q.names = [...(q.names ?? []), value];
        break;
      default:
        return { ok: false, code: "unsupported", detail: `Unknown or unsupported parameter: ${safeName(name)}.` };
    }
  }
  const size = pageSize(countRaw);
  if (size === null) return { ok: false, code: "bad_request", detail: "_count must be a whole number." };
  q.count = size;
  if (q.ids && q.ids.length > MAX_IDS) return { ok: false, code: "bad_request", detail: `At most ${MAX_IDS} _id values.` };
  q.bounds = combineBounds(bounds);
  if (q.cursorRaw) {
    q.cursor = decodeCursor(q.cursorRaw);
    if (!q.cursor) return { ok: false, code: "bad_request", detail: "The _cursor isn't valid." };
  }
  return { ok: true, query: q };
}

/** Whether an Observation matches every `category` parameter. */
function categoryMatches(resource: FhirResource, categories: string[][] | undefined): boolean {
  if (!categories) return true;
  const codes = new Set<string>();
  for (const c of (resource as { category?: Array<{ coding?: Array<{ system?: string; code?: string }> }> }).category ?? []) {
    for (const coding of c.coding ?? []) if (coding.system === OBSERVATION_CATEGORY && coding.code) codes.add(coding.code);
  }
  return categories.every((any) => any.some((code) => codes.has(code)));
}

function sourceMayMatch(source: ExportSource, categories: string[][] | undefined): boolean {
  if (!categories) return true;
  const holds = SOURCE_CATEGORIES[source.name];
  if (!holds) return true;
  return categories.every((any) => any.some((code) => holds.includes(code)));
}

/** The patient a resource belongs to (its subject), for `patient` on `_id` searches. */
function patientOf(resource: FhirResource): string | null {
  if (resource.resourceType === "Patient") return resource.id ?? null;
  const subject = (resource as { subject?: { reference?: string }; patient?: { reference?: string } }).subject ??
    (resource as { patient?: { reference?: string } }).patient;
  const ref = parseReference(subject?.reference ?? null);
  return ref?.resourceType === "Patient" ? ref.id : null;
}

/** Whether a Patient carries one of the record numbers (its identifier with the record-number type). */
function hasRecordNumber(resource: FhirResource, mrns: number[]): boolean {
  if (resource.resourceType !== "Patient") return false;
  return (resource.identifier ?? []).some((i) => !!i.value && /^\d+$/.test(i.value) && mrns.includes(Number(i.value)));
}

export interface SearchPage {
  resources: FhirResource[];
  next: SearchCursor | null;
}

export interface SearchRun {
  type: ApiResourceType;
  query: ParsedSearch;
  filter: ApiFilter;
  hash: string;
  ctx: MapperContext;
  /** Overridable for tests. */
  sources?: ExportSource[];
  maxRows?: number;
}

export class CursorError extends Error {
  constructor() {
    super("cursor");
    this.name = "CursorError";
  }
}

/** One page of results. Throws CursorError for a cursor of another query or source list. */
export async function runSearch(run: SearchRun): Promise<SearchPage> {
  const { query, type } = run;
  const cursor = query.cursor;
  if (cursor && cursor.h !== run.hash) throw new CursorError();
  if (query.count === 0 || boundsEmpty(query.bounds)) return { resources: [], next: null };
  const post = (r: FhirResource) =>
    withinBounds(r as { meta?: { lastUpdated?: string } }, query.bounds) && categoryMatches(r, type === "Observation" ? query.categories : undefined);

  // `_id`: each id read as by id (scope applied), then the other parameters; offset paging.
  if (query.ids && type !== "Group") {
    const matches: FhirResource[] = [];
    for (const id of query.ids) {
      const found = await resolveResource(type, id, { filter: run.filter, ctx: run.ctx });
      if (found.kind !== "found" || !post(found.resource)) continue;
      if (query.patients && !query.patients.includes(patientOf(found.resource) ?? "")) continue;
      if (query.mrns && !hasRecordNumber(found.resource, query.mrns)) continue;
      matches.push(found.resource);
    }
    const from = cursor?.i ?? 0;
    const page = matches.slice(from, from + query.count);
    const more = from + query.count < matches.length;
    return { resources: page, next: more ? { h: run.hash, i: from + query.count } : null };
  }

  const window = boundsWindow(query.bounds);
  const filter: ApiFilter = { ...run.filter, ...window };
  if (query.patients) filter.patientIds = query.patients;

  if (type === "Group") {
    const rows = await loadGroups(
      { filter: run.filter, ids: query.ids, names: query.names, ...window, afterId: cursor?.a ?? null, limit: query.count + 1 },
      run.ctx,
    );
    const more = rows.length > query.count;
    const page = rows.slice(0, query.count);
    const lastKey = page.length ? page[page.length - 1].key : null;
    return {
      resources: page.filter((r) => post(r.resource as FhirResource)).map((r) => r.resource as FhirResource),
      next: more && lastKey ? { h: run.hash, s: 0, a: lastKey } : null,
    };
  }

  if (query.mrns) {
    if (!query.mrns.length) return { resources: [], next: null };
    const result = await appDb.execute(sql`
      SELECT id::text AS id FROM patients
      WHERE mrn = ANY(ARRAY[${sql.join(query.mrns.map((m) => sql`${m}`), sql`, `)}]::int[])`);
    const ids = (result.rows as Array<{ id: string }>).map((r) => r.id);
    filter.patientIds = filter.patientIds ? filter.patientIds.filter((p) => ids.includes(p)) : ids;
  }

  const sources = (run.sources ?? databaseSources()).filter((s) => s.resourceType === type);
  let si = cursor?.s ?? 0;
  if (cursor && si < sources.length && cursor.n !== sources[si].name) throw new CursorError();
  const resources: FhirResource[] = [];
  const maxRows = run.maxRows ?? MAX_ROWS_PER_PAGE;
  const batch = Math.min(200, Math.max(20, query.count + 1));
  let rowsRead = 0;
  let resume: { after: string | null; partial: string | null; offset: number } = {
    after: cursor?.a ?? null,
    partial: cursor?.p ?? null,
    offset: cursor?.o ?? 0,
  };

  for (; si < sources.length; si++) {
    const source = sources[si];
    let prevKey = resume.after;
    const skipKey = resume.partial;
    const skipCount = resume.offset;
    resume = { after: null, partial: null, offset: 0 };
    if (!sourceMayMatch(source, type === "Observation" ? query.categories : undefined)) continue;
    let first = true;
    for (;;) {
      const rows = await source.fetch(prevKey, batch, run.ctx, filter);
      for (const row of rows) {
        const matching = row.resources.filter(post);
        const start = first && skipKey !== null && row.key === skipKey ? Math.min(skipCount, matching.length) : 0;
        first = false;
        for (let j = start; j < matching.length; j++) {
          if (resources.length >= query.count) {
            const next: SearchCursor = { h: run.hash, s: si, n: source.name, a: prevKey };
            if (j > 0) Object.assign(next, { p: row.key, o: j });
            return { resources, next };
          }
          resources.push(matching[j]);
        }
        prevKey = row.key;
        rowsRead++;
        if (rowsRead >= maxRows) {
          return { resources, next: { h: run.hash, s: si, n: source.name, a: prevKey } };
        }
      }
      first = false;
      if (rows.length < batch) break;
    }
  }
  return { resources, next: null };
}

export interface SearchDeps {
  db?: GuardDb;
  hooks?: GuardHooks;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": FHIR_JSON, "Cache-Control": "no-store" },
  });
}

/** The search handler (wired into API_HANDLERS.search by the lead). */
export function createSearchHandler(deps: SearchDeps = {}): ApiHandler<"search"> {
  return async (request, route, hctx) => {
    const guard = await requireApiClient(request, "search", route.type, { db: deps.db ?? appDb, hooks: deps.hooks, now: hctx.now });
    if (!guard.ok) return guard.response;
    const { ctx } = guard;
    const mctx = mapperContext(hctx);
    const params = new URL(request.url).searchParams;
    const parsed = parseSearch(route.type, params, {
      lenient: preferLenient(request.headers.get("prefer")),
      serverUrl: mctx.serverUrl,
    });
    if (!parsed.ok) {
      await ctx.count(route.type, 0, "bad_request");
      return apiErrorResponse(parsed.code, { detail: parsed.detail });
    }
    const hash = queryHash(ctx.client.id, route.type, params);
    let page: SearchPage;
    try {
      page = await runSearch({ type: route.type, query: parsed.query, filter: ctx.filter, hash, ctx: mctx });
    } catch (err) {
      if (!(err instanceof CursorError)) throw err;
      await ctx.count(route.type, 0, "bad_request");
      return apiErrorResponse("bad_request", { detail: "The _cursor belongs to another search; start again without it." });
    }
    await ctx.count(route.type, page.resources.length);
    const outcome = parsed.query.ignored.length
      ? operationOutcome("unsupported", `Ignored: ${parsed.query.ignored.join(", ")}.`, "warning")
      : null;
    return json(
      searchsetBundle({
        fhirBase: hctx.fhirBase,
        self: searchUrl(hctx.fhirBase, route.type, params, parsed.query.cursorRaw),
        next: page.next ? searchUrl(hctx.fhirBase, route.type, params, encodeCursor(page.next)) : null,
        resources: withVersionIds(page.resources),
        outcome,
      }),
    );
  };
}

export const searchHandler = createSearchHandler();
