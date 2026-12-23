// Docs: https://docs.firstline.care/openemr/it-admin-guide/
// lib/fhir/remote/register.ts
// Registers Firstline's two clients with the server's dynamic registration endpoint:
//   - pull: a backend-services client (`private_key_jwt`, our public key as `jwks`), system/
//     read and export scopes (O9);
//   - send: a confidential client (`client_secret_post`) for the authorization-code sign-in,
//     FHIR user/ write scopes plus OpenEMR's own API scopes (V5, V12).
// OpenEMR 7.0.x (V8): SMART v1 scopes only, no `private_key_jwt` method (the registered `jwks`
// still enables JWT assertions), and it answers 200 instead of 201.
// OpenEMR registers clients disabled; the admin enables them (Administration → System → API
// Clients), which the connect step tells them.

import type { RemoteHttp } from "./http";
import { errorFromResponse } from "./errors";
import { toV1, usesSmartV1 } from "./discovery";
import { jwksOf, type PullKeyPair } from "./keys";
import { PULL_SCOPES_V2, RemoteError, SEND_SCOPES_V2 } from "./types";

export interface RegistrationTarget {
  registrationUrl: string | null;
  scopesSupported: string[];
  /** token_endpoint_auth_methods_supported; empty when unknown. */
  authMethods?: string[];
}

export interface RegisteredClient {
  clientId: string;
  clientSecret: string | null;
  /** The scopes the client was registered with (v1 or v2 spelling). */
  scopes: string[];
}

async function postRegistration(
  http: RemoteHttp,
  target: RegistrationTarget,
  first: Record<string, unknown>,
  what: string,
): Promise<RegisteredClient> {
  if (!target.registrationUrl) {
    throw new RemoteError("version", `${what}: the server offers no client registration`);
  }
  const url = http.url(target.registrationUrl, what);
  let body = { ...first };
  if (usesSmartV1(target.scopesSupported)) body.scope = toV1(String(body.scope).split(" ")).join(" ");
  if (
    body.token_endpoint_auth_method === "private_key_jwt" &&
    target.authMethods?.length &&
    !target.authMethods.includes("private_key_jwt")
  ) {
    delete body.token_endpoint_auth_method;
  }

  const tried = new Set<string>();
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await http.request("POST", url, {
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      json = null;
    }
    if ((res.status === 201 || res.status === 200) && typeof json?.client_id === "string") {
      return {
        clientId: json.client_id,
        clientSecret: typeof json.client_secret === "string" ? json.client_secret : null,
        scopes: String(body.scope).split(" ").filter(Boolean),
      };
    }
    const error = String(json?.error ?? "");
    const desc = String(json?.error_description ?? "");
    if (res.status === 400 && /token_endpoint_auth_method/.test(desc) && body.token_endpoint_auth_method === "private_key_jwt" && !tried.has("auth")) {
      tried.add("auth");
      delete body.token_endpoint_auth_method;
      continue;
    }
    if (res.status === 400 && error === "invalid_scope") {
      const scopes = String(body.scope).split(" ");
      if (!tried.has("v1") && toV1(scopes).join(" ") !== body.scope) {
        tried.add("v1");
        body = { ...body, scope: toV1(scopes).join(" ") };
        continue;
      }
      if (!tried.has("filter") && target.scopesSupported.length) {
        tried.add("filter");
        const keep = new Set(["openid", "offline_access", "api:fhir", "api:oemr", ...target.scopesSupported]);
        body = { ...body, scope: scopes.filter((s) => keep.has(s)).join(" ") };
        continue;
      }
    }
    throw errorFromResponse(what, res.status, res.headers, text);
  }
  throw new RemoteError("validation", `${what}: the server kept refusing the registration`);
}

/** Registers the pull (backend-services) client with Firstline's public key. */
export function registerPullClient(
  http: RemoteHttp,
  target: RegistrationTarget,
  opts: { publicJwk: PullKeyPair["publicJwk"]; redirectUri: string; clientName?: string; scopes?: readonly string[] },
): Promise<RegisteredClient> {
  return postRegistration(
    http,
    target,
    {
      application_type: "private",
      client_name: opts.clientName ?? "Firstline (pull)",
      redirect_uris: [opts.redirectUri],
      token_endpoint_auth_method: "private_key_jwt",
      jwks: jwksOf(opts.publicJwk),
      scope: (opts.scopes ?? PULL_SCOPES_V2).join(" "),
    },
    "pull client registration",
  );
}

/** Registers the send (authorization-code) client; the answer carries its secret. */
export function registerSendClient(
  http: RemoteHttp,
  target: RegistrationTarget,
  opts: { redirectUri: string; clientName?: string; scopes?: readonly string[] },
): Promise<RegisteredClient> {
  return postRegistration(
    http,
    target,
    {
      application_type: "private",
      client_name: opts.clientName ?? "Firstline (send)",
      redirect_uris: [opts.redirectUri],
      token_endpoint_auth_method: "client_secret_post",
      scope: (opts.scopes ?? SEND_SCOPES_V2).join(" "),
    },
    "send client registration",
  );
}
