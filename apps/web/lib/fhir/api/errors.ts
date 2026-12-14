// lib/fhir/api/errors.ts
//
// FHIR-shaped, content-free errors for the API (RD17): one fixed sentence per kind, never a
// patient detail, a token or key material. Out-of-scope and unknown records look the same (404).

import type { OperationOutcome } from "fhir/r4";
import type { ApiErrorCode } from "./types";

export const FHIR_JSON = "application/fhir+json";

interface ErrorSpec {
  status: number;
  /** OperationOutcome.issue.code (FHIR issue type). */
  issue: NonNullable<OperationOutcome["issue"][number]["code"]>;
  text: string;
}

export const API_ERRORS: Record<ApiErrorCode, ErrorSpec> = {
  not_found: { status: 404, issue: "not-found", text: "Not found." },
  gone: { status: 410, issue: "deleted", text: "This record was deleted." },
  forbidden: { status: 403, issue: "forbidden", text: "This client may not read this record type." },
  invalid_token: { status: 401, issue: "login", text: "The access token is missing, expired or revoked." },
  bad_request: { status: 400, issue: "invalid", text: "The request isn't valid." },
  unsupported: { status: 400, issue: "not-supported", text: "This parameter or operation isn't supported." },
  too_many_requests: { status: 429, issue: "throttled", text: "Too many requests. Try again later." },
  not_implemented: { status: 501, issue: "not-supported", text: "Not available on this server." },
  server_error: { status: 500, issue: "exception", text: "Something went wrong on the server." },
};

/**
 * An OperationOutcome for `code`. `detail` must be a fixed, content-free phrase (for example the
 * name of an unknown parameter the client sent), never data read from the database.
 */
export function operationOutcome(
  code: ApiErrorCode,
  detail?: string,
  severity: "error" | "warning" | "information" = "error",
): OperationOutcome {
  const spec = API_ERRORS[code];
  return {
    resourceType: "OperationOutcome",
    issue: [
      {
        severity,
        code: spec.issue,
        diagnostics: detail ? `${spec.text} ${detail}` : spec.text,
      },
    ],
  };
}

export interface ApiErrorOptions {
  detail?: string;
  /** Seconds, for 429 and bulk 202s (S6, RD12). */
  retryAfterS?: number;
}

/** The HTTP answer for an API error. */
export function apiErrorResponse(code: ApiErrorCode, options: ApiErrorOptions = {}): Response {
  const spec = API_ERRORS[code];
  const headers: Record<string, string> = { "Content-Type": FHIR_JSON, "Cache-Control": "no-store" };
  if (options.retryAfterS !== undefined) headers["Retry-After"] = String(Math.max(1, Math.ceil(options.retryAfterS)));
  if (code === "invalid_token") headers["WWW-Authenticate"] = 'Bearer error="invalid_token"';
  return new Response(JSON.stringify(operationOutcome(code, options.detail)), {
    status: spec.status,
    headers,
  });
}
