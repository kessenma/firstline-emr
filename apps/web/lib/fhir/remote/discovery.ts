// lib/fhir/remote/discovery.ts
// What a FHIR server says about itself: `metadata` (CapabilityStatement: software, version,
// resources and their interactions, `$export`) and `.well-known/smart-configuration` (OAuth
// endpoints and scopes). Every endpoint must sit on the base URL's origin, or discovery fails.

import type { RemoteHttp } from "./http";
import { errorFromResponse } from "./errors";
import { RemoteError, type ServerCapabilities } from "./types";

export interface SmartEndpoints {
  authorizeUrl: string | null;
  tokenUrl: string | null;
  registrationUrl: string | null;
  scopesSupported: string[];
  /** token_endpoint_auth_methods_supported (empty when the server doesn't say). */
  authMethods: string[];
}

interface CapabilityStatementLike {
  resourceType?: string;
  fhirVersion?: string;
  software?: { name?: string; version?: string };
  rest?: Array<{
    mode?: string;
    resource?: Array<{ type?: string; interaction?: Array<{ code?: string }>; operation?: Array<{ name?: string }> }>;
    operation?: Array<{ name?: string; definition?: string }>;
    security?: { extension?: Array<{ url?: string; extension?: Array<{ url?: string; valueUri?: string }> }> };
  }>;
}

const FHIR_JSON = { Accept: "application/fhir+json, application/json" };

async function getJson<T>(http: RemoteHttp, path: string, what: string): Promise<T> {
  const res = await http.request("GET", http.url(path, what), { headers: FHIR_JSON });
  const text = await res.text();
  if (res.status < 200 || res.status >= 300) throw errorFromResponse(what, res.status, res.headers, text);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new RemoteError("connection", `${what}: the answer isn't JSON; is this a FHIR server address?`);
  }
}

function sameOrigin(http: RemoteHttp, value: unknown, what: string): string | null {
  if (typeof value !== "string" || !value) return null;
  return http.url(value, what).toString();
}

/** `.well-known/smart-configuration`, with OpenEMR's registration URL filled in when it isn't listed. */
export async function discoverSmart(http: RemoteHttp): Promise<SmartEndpoints> {
  const cfg = await getJson<Record<string, unknown>>(http, ".well-known/smart-configuration", "SMART configuration");
  const tokenUrl = sameOrigin(http, cfg.token_endpoint, "token endpoint");
  let registrationUrl = sameOrigin(http, cfg.registration_endpoint, "registration endpoint");
  // OpenEMR lists no registration_endpoint here; its OAuth base serves /registration next to
  // /token (src/FHIR/Config/ServerConfig.php getRegistrationUrl).
  if (!registrationUrl && tokenUrl && /\/token$/.test(new URL(tokenUrl).pathname)) {
    registrationUrl = http.url(tokenUrl.replace(/\/token$/, "/registration"), "registration endpoint").toString();
  }
  return {
    authorizeUrl: sameOrigin(http, cfg.authorization_endpoint, "authorize endpoint"),
    tokenUrl,
    registrationUrl,
    scopesSupported: Array.isArray(cfg.scopes_supported) ? cfg.scopes_supported.map(String) : [],
    authMethods: Array.isArray(cfg.token_endpoint_auth_methods_supported)
      ? cfg.token_endpoint_auth_methods_supported.map(String)
      : [],
  };
}

/** Reads the CapabilityStatement into resource → interactions and the `$export` flag. */
export function readCapabilityStatement(cs: CapabilityStatementLike): {
  resources: Record<string, string[]>;
  bulkExport: boolean;
  software: string | null;
  version: string | null;
  fhirVersion: string | null;
} {
  const resources: Record<string, string[]> = {};
  let bulkExport = false;
  const isExport = (name?: string, def?: string) => /^\$?export$/i.test(name ?? "") || /\/export$/i.test(def ?? "");
  for (const rest of cs.rest ?? []) {
    if (rest.mode && rest.mode !== "server") continue;
    if ((rest.operation ?? []).some((o) => isExport(o.name, o.definition))) bulkExport = true;
    for (const r of rest.resource ?? []) {
      if (!r.type) continue;
      const codes = (r.interaction ?? []).map((i) => i.code).filter((c): c is string => !!c);
      resources[r.type] = [...new Set([...(resources[r.type] ?? []), ...codes])];
      if ((r.operation ?? []).some((o) => isExport(o.name))) bulkExport = true;
    }
  }
  return {
    resources,
    bulkExport,
    software: cs.software?.name ?? null,
    version: cs.software?.version ?? null,
    fhirVersion: cs.fhirVersion ?? null,
  };
}

/** Full discovery for the connect step and the status screen. */
export async function discover(http: RemoteHttp): Promise<ServerCapabilities & { authMethods: string[] }> {
  const cs = await getJson<CapabilityStatementLike>(http, "metadata", "server metadata");
  if (cs.resourceType !== "CapabilityStatement") {
    throw new RemoteError("connection", "server metadata: not a FHIR CapabilityStatement; is this the FHIR address?");
  }
  const read = readCapabilityStatement(cs);
  let smart: SmartEndpoints = {
    authorizeUrl: null,
    tokenUrl: null,
    registrationUrl: null,
    scopesSupported: [],
    authMethods: [],
  };
  try {
    smart = await discoverSmart(http);
  } catch (e) {
    // A server without SMART can still be read for its version; the connect step reports it.
    if (!(e instanceof RemoteError) || e.kind !== "not_found") throw e;
  }
  return { baseUrl: http.baseUrl, ...read, ...smart };
}

/** True when the server only knows SMART v1 scope names (`.read` / `.write`, OpenEMR 7.0.x, V8). */
export function usesSmartV1(scopesSupported: readonly string[]): boolean {
  if (!scopesSupported.length) return false;
  const v2 = scopesSupported.some((s) => /^(system|user|patient)\/[^.]+\.[cruds]+$/.test(s));
  const v1 = scopesSupported.some((s) => /^(system|user|patient)\/[^.]+\.(read|write)$/.test(s));
  return v1 && !v2;
}

/** SMART v1 spelling of v2 scopes (`.rs` → `.read`, `.cud` → `.write`); other scopes unchanged. */
export function toV1(scopes: readonly string[]): string[] {
  const out: string[] = [];
  for (const sc of scopes) {
    const m = /^((?:system|user|patient)\/[^.]+)\.([cruds]+)$/.exec(sc);
    if (!m) {
      out.push(sc);
      continue;
    }
    if (/[rs]/.test(m[2])) out.push(`${m[1]}.read`);
    if (/[cud]/.test(m[2])) out.push(`${m[1]}.write`);
  }
  return [...new Set(out)];
}

/** Version as numbers ("8.6.0" → [8, 6, 0]); null when unreadable. */
export function versionParts(version: string | null | undefined): number[] | null {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(version ?? "");
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}

/** Minimum OpenEMR version for sending (O1: FHIR writes widened in 8.5.0). */
export const MIN_SEND_VERSION = [8, 5, 0];

/**
 * Can Firstline send to this server? OpenEMR older than 8.5 can be pulled from but not sent to
 * (README → Edge cases). Other software: only when the metadata lists create for Patient.
 */
export function sendSupport(caps: Pick<ServerCapabilities, "software" | "version" | "resources">): {
  ok: boolean;
  reason?: string;
} {
  const isOpenEmr = /openemr/i.test(caps.software ?? "");
  if (isOpenEmr) {
    const v = versionParts(caps.version);
    if (!v) {
      // 8.6.0's metadata carries no version (it is read after sign-in, openemrInfo.ts). Until
      // then: 8.5 widened FHIR writes beyond Patient (O1), so writes listed for Condition and
      // AllergyIntolerance mean a version that can take what Firstline sends.
      const writes = (t: string) => (caps.resources[t] ?? []).includes("create");
      return writes("Patient") && writes("Condition") && writes("AllergyIntolerance")
        ? { ok: true }
        : { ok: false, reason: `Sending needs OpenEMR ${MIN_SEND_VERSION.join(".")} or newer; this server doesn't accept the records Firstline sends. Pulling still works.` };
    }
    const tooOld =
      v[0] < MIN_SEND_VERSION[0] ||
      (v[0] === MIN_SEND_VERSION[0] && (v[1] < MIN_SEND_VERSION[1] || (v[1] === MIN_SEND_VERSION[1] && v[2] < MIN_SEND_VERSION[2])));
    if (tooOld) {
      return {
        ok: false,
        reason: `Sending needs OpenEMR ${MIN_SEND_VERSION.join(".")} or newer; this server runs ${caps.version}. Pulling still works.`,
      };
    }
  }
  if (!(caps.resources.Patient ?? []).includes("create")) {
    return { ok: false, reason: "The server doesn't accept new patients over FHIR." };
  }
  return { ok: true };
}
