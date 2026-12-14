// lib/fhir/api/metadata.ts
//
// `GET /api/fhir/metadata` (S8, RD15): the CapabilityStatement from P7-0's builder. No token is
// needed (FHIR clients read it first); like every API path it answers 404 while no client exists,
// which the dispatcher already does before any handler runs.

import { buildCapabilityStatement } from "./capability";
import { FHIR_JSON } from "./errors";
import type { ApiHandler } from "./handlers";

/** The statement's `date`: when this server process started (stable between requests). */
const STARTED_AT = new Date().toISOString();

export const metadataHandler: ApiHandler<"metadata"> = async (_request, _route, hctx) => {
  const statement = buildCapabilityStatement({ fhirBase: hctx.fhirBase.replace(/\/+$/, ""), date: STARTED_AT });
  return new Response(JSON.stringify(statement), {
    status: 200,
    headers: { "Content-Type": FHIR_JSON, "Cache-Control": "no-store" },
  });
};
