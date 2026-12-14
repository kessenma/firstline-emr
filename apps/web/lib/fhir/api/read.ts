// lib/fhir/api/read.ts
//
// `GET /api/fhir/<Type>/<id>` (RD8, RD17, RD20, RD21): one resource, as search and the file export
// give it. 404 when unknown or outside the client's patient scope (the two look the same); 410
// when it was deleted outright and the deletion record is in the client's scope. No versions are
// kept, so there is no `vread` and no ETag; `Last-Modified` carries `meta.lastUpdated`.

import { db as appDb } from "@/db";
import type { MapperContext } from "../jobs/types";
import { FHIR_API_PATH } from "./constants";
import { apiErrorResponse, FHIR_JSON } from "./errors";
import type { ApiHandler, HandlerContext } from "./handlers";
import { requireApiClient, type GuardDb, type GuardHooks } from "./guard";
import { resolveResource } from "./resolve";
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
    await ctx.count(route.type, 1);
    const headers: Record<string, string> = { "Content-Type": FHIR_JSON, "Cache-Control": "no-store" };
    const lastUpdated = (found.resource as { meta?: { lastUpdated?: string } }).meta?.lastUpdated;
    const t = lastUpdated ? Date.parse(lastUpdated) : NaN;
    if (!Number.isNaN(t)) headers["Last-Modified"] = new Date(t).toUTCString();
    return new Response(JSON.stringify(found.resource), { status: 200, headers });
  };
}

export const readHandler = createReadHandler();
