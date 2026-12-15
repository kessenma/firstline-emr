// lib/fhir/api/read.ts
//
// `GET /api/fhir/<Type>/<id>` (RD8, RD17, RD20, RD21): one resource, as search and the file export
// give it. 404 when unknown or outside the client's patient scope (the two look the same); 410
// when it was deleted outright and the deletion record is in the client's scope. The resource
// carries `meta.versionId` (version.ts), sent as a weak `ETag`; an `If-None-Match` naming the
// current version answers 304 with no body. No old versions are kept, so there is no `vread`.
// `Last-Modified` carries `meta.lastUpdated`.

import { db as appDb } from "@/db";
import type { MapperContext } from "../jobs/types";
import { FHIR_API_PATH } from "./constants";
import { apiErrorResponse, FHIR_JSON } from "./errors";
import type { ApiHandler, HandlerContext } from "./handlers";
import { requireApiClient, type GuardDb, type GuardHooks } from "./guard";
import { resolveResource } from "./resolve";
import { etagFor, ifNoneMatchHits, withVersionId } from "./version";
import type { DerivedIndex } from "./derivedIndex";

/** The mappers' context for a request: the server address (without `/api/fhir`) and the clock. */
export function mapperContext(hctx: HandlerContext): MapperContext {
  const base = hctx.fhirBase.replace(/\/+$/, "");
  const serverUrl = base.endsWith(FHIR_API_PATH) ? base.slice(0, -FHIR_API_PATH.length) : base;
  const now = hctx.now();
  return { serverUrl, now: () => now };
}

export interface ReadDeps {
  db?: GuardDb;
  hooks?: GuardHooks;
  index?: DerivedIndex;
}

/** The read handler (wired into API_HANDLERS.read by the lead). */
export function createReadHandler(deps: ReadDeps = {}): ApiHandler<"read"> {
  return async (request, route, hctx) => {
    const guard = await requireApiClient(request, "read", route.type, { db: deps.db ?? appDb, hooks: deps.hooks, now: hctx.now });
    if (!guard.ok) return guard.response;
    const { ctx } = guard;
    const found = await resolveResource(route.type, route.id, {
      filter: ctx.filter,
      ctx: mapperContext(hctx),
      index: deps.index,
    });
    if (found.kind === "gone") {
      await ctx.count(route.type, 0, "not_found");
      return apiErrorResponse("gone");
    }
    if (found.kind === "not_found") {
      await ctx.count(route.type, 0, "not_found");
      return apiErrorResponse("not_found");
    }
    const resource = withVersionId(found.resource);
    const meta = (resource as { meta?: { versionId?: string; lastUpdated?: string } }).meta;
    const headers: Record<string, string> = { "Content-Type": FHIR_JSON, "Cache-Control": "no-store" };
    if (meta?.versionId) headers.ETag = etagFor(meta.versionId);
    const t = meta?.lastUpdated ? Date.parse(meta.lastUpdated) : NaN;
    if (!Number.isNaN(t)) headers["Last-Modified"] = new Date(t).toUTCString();
    if (meta?.versionId && ifNoneMatchHits(request.headers.get("if-none-match"), meta.versionId)) {
      // The client's copy is current: nothing is sent, so no resource is counted as returned.
      await ctx.count(route.type, 0);
      delete headers["Content-Type"];
      return new Response(null, { status: 304, headers });
    }
    await ctx.count(route.type, 1);
    return new Response(JSON.stringify(resource), { status: 200, headers });
  };
}

export const readHandler = createReadHandler();
