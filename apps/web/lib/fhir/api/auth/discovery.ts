// lib/fhir/api/auth/discovery.ts
//
// GET /api/fhir/.well-known/smart-configuration (Phase 7 → S4, RD16). JSON whatever the Accept
// header says, absolute URLs, no token needed. Like every /api/fhir path it answers 404 while no
// unrevoked client exists (RD15; handlers.ts does that before this runs).
// Only Backend Services is offered: no authorization endpoint. `code_challenge_methods_supported`
// is a required field in SMART 2.x, so it is sent (S256 only) even though no app launch exists.

import type { SmartConfiguration } from "../api";
import { ALGS } from "../constants";
import type { ApiHandler } from "../handlers";
import { supportedScopes } from "../scopes";
import { tokenUrlFor } from "./token";

/** SMART capabilities this server has (S2, S3, RD16). */
export const SMART_CAPABILITIES = ["client-confidential-asymmetric", "permission-v1", "permission-v2"];

export function smartConfiguration(fhirBase: string): SmartConfiguration {
  return {
    token_endpoint: tokenUrlFor(fhirBase),
    grant_types_supported: ["client_credentials"],
    token_endpoint_auth_methods_supported: ["private_key_jwt"],
    token_endpoint_auth_signing_alg_values_supported: [...ALGS],
    scopes_supported: supportedScopes(),
    capabilities: [...SMART_CAPABILITIES],
    code_challenge_methods_supported: ["S256"],
  };
}

export const discoveryHandler: ApiHandler<"discovery"> = async (_request, _route, ctx) =>
  new Response(JSON.stringify(smartConfiguration(ctx.fhirBase)), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-cache" },
  });
