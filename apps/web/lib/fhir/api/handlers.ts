// lib/fhir/api/handlers.ts
//
// What answers each kind of `/api/fhir/*` request (RD1, RD15). P7-0 ships empty slots: a kind
// without a handler answers 501. Each package exports its handlers and the lead wires them into
// API_HANDLERS at its merge (the StepRegistry pattern), so no package edits this file:
//   P7-A token, discovery · P7-B metadata, read, search · P7-C export, status, cancel, file.
// While no unrevoked client exists every path answers 404, whatever is wired (RD15).

import { apiErrorResponse, FHIR_JSON, operationOutcome } from "./errors";
import { routeApiRequest, type ApiRoute, type RouteKind } from "./router";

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

/** The wired handlers. Empty in P7-0. */
export const API_HANDLERS: ApiHandlers = {};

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
    console.error("[fhir-api] request failed:", err instanceof Error ? err.name : "error");
    return apiErrorResponse("server_error");
  }
}
