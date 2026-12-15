// lib/fhir/api/api.ts
//
// Route shapes of the read-only FHIR API (Phase 7). P7-0 ships the shapes only; each route belongs
// to the package that builds it (phase file → Packages). Base: `<server>/api/fhir` (RD1).
//
//   POST /api/fhir/auth/token  (form)  TokenRequest → TokenResponse | TokenError       (P7-A)
//        client_credentials + private_key_jwt only (RD2, RD5). 400 invalid_scope when nothing
//        is left after RD16; 400/401 invalid_client with a short reason, never key material.
//   GET  /api/fhir/.well-known/smart-configuration            → SmartConfiguration     (P7-A)
//   GET  /api/fhir/metadata                                   → CapabilityStatement    (P7-B)
//        No token needed; 404 while no client exists (RD15), like every path here.
//   GET  /api/fhir/<Type>/<id>                                 → the resource           (P7-B)
//        404 out of scope or unknown; 410 a recorded deletion in scope (RD20).
//   GET  /api/fhir/<Type>?<params>                             → searchset Bundle       (P7-B)
//   GET  /api/fhir/Group/<mission id>, /api/fhir/Group?…       → Group / searchset      (P7-B)
//   GET  /api/fhir/$export, /api/fhir/Patient/$export,
//        /api/fhir/Group/<mission id>/$export                  → 202 + Content-Location (P7-C)
//   GET    /api/fhir/bulk/<job>                                → 202 | 200 BulkManifest  (P7-C)
//   DELETE /api/fhir/bulk/<job>                                → 202                     (P7-C)
//   GET    /api/fhir/bulk/<job>/<file>                         → NDJSON (gzip on request) (P7-C)
//
//   Admin (P7-D), 401 signed out, 403 not an admin; errors { error, details? } as other
//   data exchange routes:
//   GET    /api/admin/data-exchange/api-clients                 → ApiClientListResponse
//   POST   /api/admin/data-exchange/api-clients   ApiClientRequest → ApiClientView (201)
//   PUT    /api/admin/data-exchange/api-clients/<id>  ApiClientRequest → ApiClientView
//   POST   /api/admin/data-exchange/api-clients/<id>/revoke    → ApiClientView
//
// Every FHIR error is an OperationOutcome (errors.ts, RD17).

import type { Bundle, BundleEntry, CapabilityStatement, Group } from "fhir/r4";
import type { ApiAlg } from "./constants";
import type { ApiResourceType, PatientScope } from "./types";

export const API_ROUTES = {
  base: "/api/fhir",
  token: "/api/fhir/auth/token",
  smartConfiguration: "/api/fhir/.well-known/smart-configuration",
  metadata: "/api/fhir/metadata",
  bulk: "/api/fhir/bulk",
  adminClients: "/api/admin/data-exchange/api-clients",
} as const;

// ── Token (P7-A) ──

export const CLIENT_ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";

/** The form fields of a token request (S1). */
export interface TokenRequest {
  grant_type: "client_credentials";
  scope: string;
  client_assertion_type: typeof CLIENT_ASSERTION_TYPE;
  client_assertion: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  /** Granted scopes, in the words the client asked (RD16). */
  scope: string;
}

export interface TokenError {
  /**
   * OAuth 2.0 codes, plus `rate_limited` (an extension code; OAuth has none for this) with 429
   * and Retry-After when a client asks for more than TOKEN_RATE_PER_MIN tokens a minute.
   */
  error: "invalid_client" | "invalid_scope" | "invalid_request" | "unsupported_grant_type" | "rate_limited";
  /** Short and content-free; never key material. */
  error_description?: string;
}

/** Claims of the client's signed assertion (S2). */
export interface ClientAssertionClaims {
  iss: string;
  sub: string;
  aud: string;
  exp: number;
  jti: string;
  iat?: number;
  nbf?: number;
}

export interface ClientAssertionHeader {
  alg: ApiAlg | string;
  kid?: string;
  typ?: string;
  jku?: string;
}

/** `.well-known/smart-configuration` (S4). */
export interface SmartConfiguration {
  issuer?: string;
  token_endpoint: string;
  grant_types_supported: ["client_credentials"];
  token_endpoint_auth_methods_supported: ["private_key_jwt"];
  token_endpoint_auth_signing_alg_values_supported: ApiAlg[];
  scopes_supported: string[];
  capabilities: string[];
  code_challenge_methods_supported: ["S256"];
}

// ── Bulk (P7-C) ──

export interface BulkFileItem {
  type: string;
  url: string;
  count?: number;
}

/** The finished export's manifest (S6, S7, S9). `deleted` only when `_since` was given. */
export interface BulkManifest {
  transactionTime: string;
  request: string;
  requiresAccessToken: true;
  output: BulkFileItem[];
  /** Items of type "Bundle": NDJSON of `transaction` Bundles with DELETE entries (RD19). */
  deleted?: BulkFileItem[];
  error: BulkFileItem[];
}

/** One line of the `deleted` file (S9). */
export interface DeletedBundle extends Bundle {
  type: "transaction";
  entry: Array<BundleEntry & { request: { method: "DELETE"; url: string } }>;
}

/** What the kick-off stores on the job (`fhir_jobs.options`). */
export interface ApiExportOptions extends Record<string, unknown> {
  level: "system" | "patient" | "group";
  /** The mission id for a Group export. */
  group?: string;
  /** Requested ∩ granted types (none asked = all granted). */
  types: string[];
  since?: string;
  until?: string;
  /** `transactionTime` (ISO), kick-off minus TRANSACTION_OVERLAP_MS. */
  transactionTime: string;
  /** The request URL as received, for the manifest's `request`. */
  request: string;
  /** The client's missions at kick-off, for the log only (each step reads them again). */
  scopeSnapshot: { patientScope: PatientScope; missionIds: string[] };
}

// ── Group (P7-B) ──

/** A mission as a Group (RD21): no member list. */
export type GroupResource = Group & {
  type: "person";
  actual: true;
};

export type { CapabilityStatement };

// ── Admin (P7-D) ──

export interface ApiClientRequest {
  name: string;
  contact?: string | null;
  /** Exactly one of `jwks` and `jwksUrl`. A single JWK is accepted and stored as a set. */
  jwks?: { keys: Array<Record<string, unknown>> } | Record<string, unknown> | null;
  jwksUrl?: string | null;
  allowPrivateAddress?: boolean;
  resourceTypes: ApiResourceType[];
  bulkAllowed: boolean;
  patientScope: PatientScope;
  missionIds: string[];
  /** Required (true) when patientScope is "all" (Q131). */
  confirmAllPatients?: boolean;
}

export interface ApiClientView {
  id: string;
  name: string;
  contact: string | null;
  keySource: "jwks" | "url";
  /** `kid`s of a pasted set, and a short fingerprint hint; never the key itself. */
  keyIds: string[];
  keyHint: string | null;
  jwksUrl: string | null;
  allowPrivateAddress: boolean;
  resourceTypes: ApiResourceType[];
  bulkAllowed: boolean;
  patientScope: PatientScope;
  missionIds: string[];
  state: "active" | "revoked";
  createdAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  lastTokenAt: string | null;
  /** Counts over the last 24 hours, from fhir_api_usage. */
  requests24h: number;
  refused24h: number;
  /** What the other system needs (shown after saving and on the row). */
  fhirBaseUrl: string;
  tokenUrl: string;
}

export interface ApiClientListResponse {
  clients: ApiClientView[];
}
