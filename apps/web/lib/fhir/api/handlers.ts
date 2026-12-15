// lib/fhir/api/handlers.ts
//
// What answers each kind of `/api/fhir/*` request (RD1, RD15). A kind without a handler answers
// 501. Each package exports its handlers and they are wired here (the StepRegistry pattern):
//   P7-A token, discovery (./auth) · P7-B metadata, read, search (./readWiring) ·
//   P7-C export, status, cancel, file (./bulk/handlers).
// The guard's rate and usage hooks (P7-B) are set here too, not in guard.ts: rate.ts and usage.ts
// import the guard's types, and the route imports this file before any request is guarded.
// While no unrevoked client exists every path answers 404, whatever is wired (RD15).

import { demoBlockedResponse } from "@/lib/demo/http";
import { discoveryHandler, tokenHandler } from "./auth";
import { bulkHandlers } from "./bulk/handlers";
import { apiErrorResponse, FHIR_JSON, operationOutcome } from "./errors";
import { guardHooks } from "./guard";
import { READ_API_HANDLERS, READ_GUARD_HOOKS } from "./readWiring";
import { routeApiRequest, type ApiRoute, type RouteKind } from "./router";

Object.assign(guardHooks, READ_GUARD_HOOKS);

export interface HandlerContext {
  /** `<server>/api/fhir`, from getServerBaseUrl() (RF12). */
  fhirBase: string;
  now: () => Date;
}

export type ApiHandler<K extends RouteKind = RouteKind> = (
  request: Request,
  route: Extract<ApiRoute, { kind: K }>,
  ctx: HandlerContext,
) => Promise<Response>;

export type ApiHandlers = { [K in RouteKind]?: ApiHandler<K> };

/** The wired handlers: every route kind has one. */
export const API_HANDLERS: ApiHandlers = {
  token: tokenHandler,
  discovery: discoveryHandler,
  ...READ_API_HANDLERS,
  export: bulkHandlers.export,
  status: bulkHandlers.status,
  cancel: bulkHandlers.cancel,
  file: bulkHandlers.file,
};

export interface DispatchDeps {
  handlers: ApiHandlers;
  /** RD15: whether at least one unrevoked client exists. */
  isOn: () => Promise<boolean>;
  fhirBase: string;
  now?: () => Date;
}

/** Routes one request. Never throws: errors become a content-free 500. */
export async function dispatchApiRequest(
  request: Request,
  segments: readonly string[],
  deps: DispatchDeps,
): Promise<Response> {
  try {
    if (!(await deps.isOn())) return apiErrorResponse("not_found");
    const route = routeApiRequest(request.method, segments);
    if (route.kind === "unknown") return apiErrorResponse("not_found");
    if (route.kind === "not_allowed") {
      return new Response(JSON.stringify(operationOutcome("unsupported", "Method not allowed.")), {
        status: 405,
        headers: { "Content-Type": FHIR_JSON, Allow: route.allow.join(", "), "Cache-Control": "no-store" },
      });
    }
    const handler = deps.handlers[route.kind] as ApiHandler | undefined;
    if (!handler) return apiErrorResponse("not_implemented");
    return await handler(request, route as never, { fhirBase: deps.fhirBase, now: deps.now ?? (() => new Date()) });
  } catch (err) {
    // A demo's storage guard refused an export file (lib/demo/http.ts): the contract's 403.
    const blocked = demoBlockedResponse(err);
    if (blocked) return blocked;
    console.error("[fhir-api] request failed:", err instanceof Error ? err.name : "error");
    return apiErrorResponse("server_error");
  }
}
