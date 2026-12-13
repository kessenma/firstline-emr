// lib/fhir/remote/auth.ts
// Tokens for the two clients.
//   Pull: `client_credentials` with a client assertion signed by the stored private key
//         (keys.ts). OpenEMR's tokens last about a minute, so one is fetched when needed and
//         reused until shortly before it expires.
//   Send: authorization code + PKCE (S256) once, with `offline_access`; afterwards the refresh
//         token. OpenEMR rotates the refresh token on every use and revokes the old one (V6):
//         the new one is handed to SaveRefreshToken and awaited before the access token is used,
//         so a crash can't leave only a revoked token stored. A refused, replaced or revoked
//         refresh token is RemoteError kind "auth" (someone signs in again).

import { createHash, randomBytes } from "node:crypto";
import type { RemoteHttp } from "./http";
import { errorFromResponse, parseErrorBody } from "./errors";
import { signClientAssertion } from "./keys";
import { RemoteError, type PullCredentials, type SaveRefreshToken, type SendCredentials } from "./types";

/** Seconds before expiry at which a cached access token is replaced. */
const EXPIRY_MARGIN_S = 15;
const DEFAULT_LIFETIME_S = 60;
const AUTH_ERRORS = new Set([
  "invalid_grant",
  "invalid_request",
  "invalid_client",
  "unauthorized_client",
  "invalid_scope",
  "access_denied",
]);

interface TokenAnswer {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  scope?: string;
  id_token?: string;
}

async function postToken(
  http: RemoteHttp,
  tokenUrl: string,
  form: Record<string, string>,
  what: string,
  authMessage: string,
): Promise<TokenAnswer> {
  const res = await http.request("POST", http.url(tokenUrl, what), {
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(form).toString(),
  });
  const text = await res.text();
  if (res.status === 200) {
    let json: TokenAnswer | null = null;
    try {
      json = JSON.parse(text) as TokenAnswer;
    } catch {
      json = null;
    }
    if (json?.access_token) return json;
    throw new RemoteError("connection", `${what}: the token answer has no access token`, { status: 200 });
  }
  const parsed = parseErrorBody(text);
  if ((res.status === 400 || res.status === 401) && (!parsed.oauthError || AUTH_ERRORS.has(parsed.oauthError))) {
    throw new RemoteError("auth", `${authMessage} (${res.status}${parsed.oauthError ? ` ${parsed.oauthError}` : ""})`, {
      status: res.status,
      serverMessage: parsed.serverMessage,
    });
  }
  throw errorFromResponse(what, res.status, res.headers, text);
}

export interface TokenSource {
  /** A valid access token (fetched or refreshed when needed). */
  token(): Promise<string>;
  /** Forget the cached access token (after a 401). */
  invalidate(): void;
}

type Clock = () => Date;

/** client_credentials with a signed JWT; system/ scopes. */
export function pullTokenSource(opts: {
  http: RemoteHttp;
  tokenUrl: () => Promise<string>;
  credentials: PullCredentials;
  scopes: readonly string[];
  now?: Clock;
}): TokenSource {
  const now = opts.now ?? (() => new Date());
  let cached: { token: string; expiresAt: number } | null = null;
  let inFlight: Promise<string> | null = null;
  async function fetchToken(): Promise<string> {
    const tokenUrl = await opts.tokenUrl();
    const answer = await postToken(
      opts.http,
      tokenUrl,
      {
        grant_type: "client_credentials",
        client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
        client_assertion: signClientAssertion(opts.credentials, tokenUrl, now()),
        scope: opts.scopes.join(" "),
      },
      "pull token",
      "OpenEMR refused Firstline's pull key: check that the client is enabled and the key is the one shown",
    );
    cached = {
      token: answer.access_token!,
      expiresAt: now().getTime() + (answer.expires_in ?? DEFAULT_LIFETIME_S) * 1000,
    };
    return cached.token;
  }
  return {
    async token() {
      if (cached && cached.expiresAt - EXPIRY_MARGIN_S * 1000 > now().getTime()) return cached.token;
      inFlight ??= fetchToken().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
    invalidate() {
      cached = null;
    },
  };
}

/** Refresh-token grant with rotation (V6). One refresh at a time per client. */
export function sendTokenSource(opts: {
  http: RemoteHttp;
  tokenUrl: () => Promise<string>;
  credentials: SendCredentials;
  saveRefreshToken: SaveRefreshToken;
  now?: Clock;
}): TokenSource {
  const now = opts.now ?? (() => new Date());
  // Kept in memory too: if saving fails after OpenEMR rotated, a retry in this process still
  // holds the only valid token and saves it on the next refresh.
  let refreshToken = opts.credentials.refreshToken;
  let cached: { token: string; expiresAt: number } | null = null;
  let inFlight: Promise<string> | null = null;

  async function refresh(): Promise<string> {
    if (!refreshToken) throw new RemoteError("auth", "Not signed in to OpenEMR for sending: sign in first");
    const form: Record<string, string> = {
      grant_type: "refresh_token",
      client_id: opts.credentials.clientId,
      refresh_token: refreshToken,
    };
    if (opts.credentials.clientSecret) form.client_secret = opts.credentials.clientSecret;
    const answer = await postToken(
      opts.http,
      await opts.tokenUrl(),
      form,
      "send token refresh",
      "OpenEMR refused the stored sign-in (expired, replaced or revoked): sign in to OpenEMR again",
    );
    if (answer.refresh_token && answer.refresh_token !== refreshToken) {
      refreshToken = answer.refresh_token;
      const expiresAt = answer.refresh_token_expires_in
        ? new Date(now().getTime() + answer.refresh_token_expires_in * 1000)
        : null;
      await opts.saveRefreshToken(answer.refresh_token, expiresAt);
    }
    cached = {
      token: answer.access_token!,
      expiresAt: now().getTime() + (answer.expires_in ?? DEFAULT_LIFETIME_S) * 1000,
    };
    return cached.token;
  }

  return {
    async token() {
      if (cached && cached.expiresAt - EXPIRY_MARGIN_S * 1000 > now().getTime()) return cached.token;
      inFlight ??= refresh().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
    invalidate() {
      cached = null;
    },
  };
}

// ── Authorization-code sign-in (the connect screen's "Sign in to OpenEMR") ──

export interface Pkce {
  verifier: string;
  challenge: string;
}

export function createPkce(): Pkce {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function createState(): string {
  return randomBytes(16).toString("base64url");
}

/** The URL the admin's browser opens. `aud` is the FHIR base URL. */
export function buildAuthorizeUrl(opts: {
  http: RemoteHttp;
  authorizeUrl: string;
  clientId: string;
  redirectUri: string;
  scopes: readonly string[];
  state: string;
  codeChallenge: string;
}): string {
  const u = opts.http.url(opts.authorizeUrl, "authorize endpoint");
  const q = new URLSearchParams({
    response_type: "code",
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    scope: opts.scopes.join(" "),
    state: opts.state,
    aud: opts.http.baseUrl,
    code_challenge: opts.codeChallenge,
    code_challenge_method: "S256",
  });
  for (const [k, v] of q) u.searchParams.set(k, v);
  return u.toString();
}

export interface SignInResult {
  refreshToken: string;
  accessToken: string;
  /** Scopes the server granted (OpenEMR leaves out api:fhir / api:oemr, V12). */
  grantedScopes: string | null;
  /** Display only, read from the id token without checking it. */
  signedInAs: string | null;
}

/** Name from an id token's claims, for display only (never used to decide anything). */
export function displayNameFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const claims = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    for (const k of ["name", "preferred_username", "email"]) {
      if (typeof claims[k] === "string" && claims[k]) return claims[k] as string;
    }
    const full = [claims.given_name, claims.family_name].filter((x) => typeof x === "string" && x).join(" ");
    return full || null;
  } catch {
    return null;
  }
}

/** Exchanges the callback's code (with the PKCE verifier) for tokens. Needs offline_access. */
export async function exchangeCode(opts: {
  http: RemoteHttp;
  tokenUrl: string;
  clientId: string;
  clientSecret?: string | null;
  code: string;
  redirectUri: string;
  verifier: string;
}): Promise<SignInResult> {
  const form: Record<string, string> = {
    grant_type: "authorization_code",
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    code: opts.code,
    code_verifier: opts.verifier,
  };
  if (opts.clientSecret) form.client_secret = opts.clientSecret;
  const answer = await postToken(opts.http, opts.tokenUrl, form, "sign-in", "OpenEMR refused the sign-in");
  if (!answer.refresh_token) {
    throw new RemoteError("auth", "OpenEMR gave no refresh token: allow offline access when signing in");
  }
  return {
    refreshToken: answer.refresh_token,
    accessToken: answer.access_token!,
    grantedScopes: answer.scope ?? null,
    signedInAs: displayNameFromIdToken(answer.id_token),
  };
}
