// lib/fhir/remote/errors.ts
// Turns another server's error answers into RemoteError (types.ts). The server's own words go in
// details.serverMessage only: they may hold patient text, so callers show them to admins and
// never log them. The error message itself names status, fields and issue codes only.
//
// OpenEMR (fhir-mapping.md → V11): refusals are `{"validationErrors": {field: {rule: message}}}`;
// "not supported" and unreadable resources are OperationOutcome; 401 for a missing or expired
// token; 405 for writes it doesn't support (V4).

import { RemoteError, type RemoteErrorKind } from "./types";

/** Longest server text kept in serverMessage. */
const MAX_SERVER_MESSAGE = 2000;

/** Seconds from a Retry-After header (delta-seconds or an HTTP date), or undefined. */
export function parseRetryAfter(value: string | null | undefined, now: Date = new Date()): number | undefined {
  if (!value) return undefined;
  const v = value.trim();
  if (/^\d+$/.test(v)) return Number(v);
  const at = Date.parse(v);
  if (Number.isNaN(at)) return undefined;
  return Math.max(0, Math.ceil((at - now.getTime()) / 1000));
}

function clip(s: string): string {
  return s.length > MAX_SERVER_MESSAGE ? `${s.slice(0, MAX_SERVER_MESSAGE)}…` : s;
}

interface ParsedBody {
  fields: string[];
  serverMessage?: string;
  issueCodes: string[];
  oauthError?: string;
}

/** Reads the parts of an error body we act on. Never throws. */
export function parseErrorBody(text: string): ParsedBody {
  const out: ParsedBody = { fields: [], issueCodes: [] };
  if (!text) return out;
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    out.serverMessage = clip(text);
    return out;
  }
  if (!json || typeof json !== "object") {
    out.serverMessage = clip(text);
    return out;
  }
  const j = json as Record<string, unknown>;
  if (j.resourceType === "OperationOutcome" && Array.isArray(j.issue)) {
    const issues = j.issue as Array<Record<string, unknown>>;
    out.issueCodes = issues.map((i) => String(i.code ?? "")).filter(Boolean);
    const words = issues
      .map((i) => {
        const details = i.details as { text?: unknown } | undefined;
        return String(i.diagnostics ?? details?.text ?? i.code ?? "");
      })
      .filter(Boolean);
    if (words.length) out.serverMessage = clip(words.join(" | "));
    out.fields = issues
      .flatMap((i) => (Array.isArray(i.expression) ? i.expression : Array.isArray(i.location) ? i.location : []))
      .map(String);
    return out;
  }
  if (j.validationErrors && typeof j.validationErrors === "object") {
    const v = j.validationErrors as Record<string, unknown>;
    out.fields = Object.keys(v);
    out.serverMessage = clip(
      Object.entries(v)
        .map(([field, rules]) => {
          const msgs =
            rules && typeof rules === "object" ? Object.values(rules as Record<string, unknown>).map(String) : [String(rules)];
          return `${field}: ${msgs.join(", ")}`;
        })
        .join("; "),
    );
    return out;
  }
  if (typeof j.error === "string") {
    out.oauthError = j.error;
    out.serverMessage = clip(
      typeof j.error_description === "string" ? `${j.error}: ${j.error_description}` : j.error,
    );
    return out;
  }
  out.serverMessage = clip(typeof j.message === "string" ? j.message : text);
  return out;
}

/**
 * The RemoteError for a non-2xx answer. `what` names the action without patient content
 * ("Patient create", "export status").
 */
export function errorFromResponse(
  what: string,
  status: number,
  headers: Headers,
  bodyText: string,
  now: Date = new Date(),
): RemoteError {
  const body = parseErrorBody(bodyText);
  const retryAfter = parseRetryAfter(headers.get("retry-after"), now);
  const base = { status, serverMessage: body.serverMessage, fields: body.fields.length ? body.fields : undefined };
  const err = (kind: RemoteErrorKind, message: string, extra: Partial<RemoteError["details"]> = {}) =>
    new RemoteError(kind, message, { ...base, ...extra });

  // OpenEMR also answers 401 (not 403) when the token lacks the scope for this resource.
  if (status === 401) return err("auth", `${what}: the sign-in was refused (401): expired, revoked, or without access to this`);
  if (status === 403) return err("auth", `${what}: not allowed with the granted access (403)`);
  if (status === 404) return err("not_found", `${what}: not found (404)`);
  if (status === 405 || status === 501 || body.issueCodes.includes("not-supported")) {
    return err("version", `${what}: not supported by this server (${status})`);
  }
  if (status === 408 || status === 425 || status === 429 || status >= 500) {
    return err("transient", `${what}: the server is busy or failing (${status})`, { retryAfter });
  }
  if (status >= 300 && status < 400) {
    return err("connection", `${what}: the server answered with a redirect (${status}); redirects aren't followed`);
  }
  const named = body.fields.length
    ? `fields ${body.fields.join(", ")}`
    : body.issueCodes.length
      ? `issue ${body.issueCodes.join(", ")}`
      : "no reason given";
  return err("validation", `${what} refused (${status}): ${named}`);
}

/** Network-level failures (no HTTP answer) → transient, or connection for refused/TLS problems. */
export function errorFromNetwork(what: string, e: unknown): RemoteError {
  if (e instanceof RemoteError) return e;
  const code = String((e as { code?: unknown })?.code ?? "");
  if (/CERT|SELF_SIGNED|TLS|SSL|UNABLE_TO_VERIFY|ALTNAME/i.test(code)) {
    return new RemoteError("connection", `${what}: the server's certificate wasn't accepted (${code})`);
  }
  return new RemoteError("transient", `${what}: no answer from the server${code ? ` (${code})` : ""}`);
}
