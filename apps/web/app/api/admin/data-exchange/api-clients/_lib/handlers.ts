// app/api/admin/data-exchange/api-clients/_lib/handlers.ts
// The admin routes for FHIR API clients (lib/fhir/api/api.ts → Admin): the admin check (401
// signed out, 403 not an admin), the body check (400), then the work in lib/fhir/api/admin.ts
// (404 unknown client, 409 revoked). The work is passed in so the route test runs without a
// database. Every answer is `no-store`.

import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { withAdmin, type AdminDeps } from "@/lib/fhir/jobs/http";
import type { ApiClientListResponse, ApiClientView } from "@/lib/fhir/api/api";
import {
  assertClientId,
  createApiClient,
  listApiClients,
  parseApiClientRequest,
  revokeApiClient,
  updateApiClient,
  type ApiClientActor,
  type ParsedClientRequest,
} from "@/lib/fhir/api/admin";

export interface ApiClientsWork {
  list(): Promise<ApiClientListResponse>;
  create(actor: ApiClientActor, body: ParsedClientRequest): Promise<ApiClientView>;
  update(actor: ApiClientActor, id: string, body: ParsedClientRequest): Promise<ApiClientView>;
  revoke(actor: ApiClientActor, id: string): Promise<ApiClientView>;
}

export interface ApiClientsRouteDeps extends AdminDeps {
  work: ApiClientsWork;
}

const realWork: ApiClientsWork = {
  list: () => listApiClients(),
  create: (actor, body) => createApiClient(actor, body),
  update: (actor, id, body) => updateApiClient(actor, id, body),
  revoke: (actor, id) => revokeApiClient(actor, id),
};

const NO_STORE = { "Cache-Control": "no-store" };

function ok(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (!text.trim()) throw new JobApiError(400, "Send a JSON body");
  try {
    return JSON.parse(text);
  } catch {
    throw new JobApiError(400, "Send a JSON body");
  }
}

export function apiClientsHandlers(deps: Partial<ApiClientsRouteDeps> = {}) {
  const { work: w, ...admin } = deps;
  const work = { ...realWork, ...w };
  return {
    /** GET /api-clients */
    list: (request: Request) => withAdmin(request, async () => ok(await work.list()), admin),
    /** POST /api-clients */
    create: (request: Request) =>
      withAdmin(request, async (actor) => ok(await work.create(actor, parseApiClientRequest(await readJson(request))), 201), admin),
    /** PUT /api-clients/<id> */
    update: (request: Request, id: string) =>
      withAdmin(
        request,
        async (actor) => {
          const clientId = assertClientId(id);
          return ok(await work.update(actor, clientId, parseApiClientRequest(await readJson(request), { forUpdate: true })));
        },
        admin,
      ),
    /** POST /api-clients/<id>/revoke */
    revoke: (request: Request, id: string) =>
      withAdmin(request, async (actor) => ok(await work.revoke(actor, assertClientId(id))), admin),
  };
}

export const handlers = apiClientsHandlers();
