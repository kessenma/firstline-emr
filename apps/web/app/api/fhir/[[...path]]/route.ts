// Docs: https://docs.firstline.care/openemr/api/
// apps/web/app/api/fhir/[[...path]]/route.ts
// The read-only FHIR API (OpenEMR plan, Phase 7; lib/fhir/api/). Server to server: every request
// checks its own bearer token (lib/fhir/api/guard.ts); no session cookie is read. While no
// unrevoked API client exists, every path here answers 404 (RD15).

import { db } from "@/db";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { apiIsOn } from "@/lib/fhir/api/guard";
import { API_HANDLERS, dispatchApiRequest } from "@/lib/fhir/api/handlers";
import { FHIR_API_PATH } from "@/lib/fhir/api/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ path?: string[] }> };

async function handle(request: Request, { params }: Params): Promise<Response> {
  const { path } = await params;
  return dispatchApiRequest(request, path ?? [], {
    handlers: API_HANDLERS,
    isOn: () => apiIsOn(db),
    fhirBase: `${getServerBaseUrl()}${FHIR_API_PATH}`,
  });
}

export const GET = handle;
export const HEAD = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
