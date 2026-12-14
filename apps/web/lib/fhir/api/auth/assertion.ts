// lib/fhir/api/auth/assertion.ts
//
// Checks a client's signed assertion (Phase 7 → RD5, S2): the JWT a system sends to the token
// route instead of a secret. Every failure is `invalid_client` with a fixed, short reason that
// names no key material (RD5). The `jti` replay check needs the database and is the token
// route's next step (token.ts); everything else is here.
//
//   header: alg RS384 or ES384, a kid, jku (if any) = the registered key set URL
//   claims: iss = sub = a known, unrevoked client id; aud = the token URL exactly; exp in the
//           future and at most ASSERTION_MAX_S ahead (CLOCK_LEEWAY_S for clocks); a jti
//   key:    by kid + kty from the pasted set or the URL's set (refetched once on an unknown kid)

import jwt from "jsonwebtoken";
import { ALGS, ASSERTION_MAX_S, type ApiAlg } from "../constants";
import { assertionKeepUntil, assertionTimeProblem } from "../rules";
import type { ClientAssertionClaims, ClientAssertionHeader } from "../api";
import { parseKeySet, selectKey, type ClientKey } from "./keys";
import type { UrlKeysResult } from "./jwks";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Longer `jti`s are refused (they are stored until the assertion expires). */
export const JTI_MAX_LENGTH = 255;
/** Longer assertions are refused before any parsing. */
export const ASSERTION_MAX_LENGTH = 16_384;

export type AssertionFailure =
  | "malformed"
  | "alg"
  | "missing_kid"
  | "iss_sub"
  | "unknown_client"
  | "jku"
  | "key_fetch"
  | "key_set"
  | "unknown_kid"
  | "ambiguous_kid"
  | "signature"
  | "aud"
  | "expired"
  | "too_far"
  | "not_yet"
  | "jti"
  | "replayed";

/** The `error_description` per failure: fixed sentences, no key material (RD5). */
export function assertionMessage(failure: AssertionFailure, tokenUrl: string): string {
  switch (failure) {
    case "malformed":
      return "The client assertion isn't a signed JWT.";
    case "alg":
      return `The client assertion must be signed with ${ALGS.join(" or ")}.`;
    case "missing_kid":
      return "The client assertion's header needs a kid.";
    case "iss_sub":
      return "iss and sub must both be the client id.";
    case "unknown_client":
      return "Unknown or revoked client.";
    case "jku":
      return "jku doesn't match the registered key set URL.";
    case "key_fetch":
      return "Couldn't fetch the client's key set.";
    case "key_set":
      return "The client's key set can't be used.";
    case "unknown_kid":
      return "No registered key has this kid for this algorithm.";
    case "ambiguous_kid":
      return "More than one registered key has this kid.";
    case "signature":
      return "The client assertion's signature doesn't verify.";
    case "aud":
      return `aud must be ${tokenUrl}`;
    case "expired":
      return "The client assertion has expired; check the clock.";
    case "too_far":
      return `exp is more than ${ASSERTION_MAX_S / 60} minutes ahead; check the clock.`;
    case "not_yet":
      return "The client assertion isn't valid yet; check the clock.";
    case "jti":
      return "The client assertion needs a jti.";
    case "replayed":
      return "This client assertion was already used.";
  }
}

/** The client row as far as authentication needs it. */
export interface AssertionClient {
  id: string;
  revokedAt: Date | null;
  jwks: unknown;
  jwksUrl: string | null;
  allowPrivateAddress: boolean;
}

export interface AssertionDeps {
  /** The token URL, which `aud` must equal (`<fhir base>/auth/token`). */
  tokenUrl: string;
  now: Date;
  loadClient(id: string): Promise<AssertionClient | null>;
  /** Keys at a key set URL (jwks.ts `keysFromUrl`). */
  urlKeys(url: string, opts: { allowPrivate: boolean; refresh?: boolean }): Promise<UrlKeysResult>;
}

export type AssertionResult =
  | { ok: true; client: AssertionClient; claims: ClientAssertionClaims; alg: ApiAlg; keepUntil: Date }
  | { ok: false; failure: AssertionFailure; /** Set once the client is known (usage counts). */ clientId?: string };

function decode(assertion: string): { header: ClientAssertionHeader; payload: Record<string, unknown> } | null {
  if (!assertion || assertion.length > ASSERTION_MAX_LENGTH) return null;
  if (assertion.split(".").length !== 3) return null;
  try {
    const decoded = jwt.decode(assertion, { complete: true, json: true });
    if (!decoded || typeof decoded.payload !== "object" || decoded.payload === null) return null;
    return { header: decoded.header as ClientAssertionHeader, payload: decoded.payload as Record<string, unknown> };
  } catch {
    return null;
  }
}

function audMatches(aud: unknown, tokenUrl: string): boolean {
  if (typeof aud === "string") return aud === tokenUrl;
  if (Array.isArray(aud)) return aud.length > 0 && aud.every((a) => typeof a === "string") && aud.includes(tokenUrl);
  return false;
}

async function keyFor(
  client: AssertionClient,
  kid: string,
  alg: ApiAlg,
  deps: AssertionDeps,
): Promise<{ ok: true; key: ClientKey } | { ok: false; failure: AssertionFailure }> {
  if (client.jwksUrl) {
    let res = await deps.urlKeys(client.jwksUrl, { allowPrivate: client.allowPrivateAddress });
    if (!res.ok) return { ok: false, failure: res.problem === "fetch_failed" ? "key_fetch" : "key_set" };
    let choice = selectKey(res.keys, kid, alg);
    if (!choice.ok && choice.problem === "unknown_kid" && res.fromCache) {
      // Key rotation: the hosted set may have changed since it was cached. One refetch.
      res = await deps.urlKeys(client.jwksUrl, { allowPrivate: client.allowPrivateAddress, refresh: true });
      if (!res.ok) return { ok: false, failure: res.problem === "fetch_failed" ? "key_fetch" : "key_set" };
      choice = selectKey(res.keys, kid, alg);
    }
    if (!choice.ok) return { ok: false, failure: choice.problem === "ambiguous_kid" ? "ambiguous_kid" : "unknown_kid" };
    return { ok: true, key: choice.key };
  }
  const parsed = parseKeySet(client.jwks, { strict: false });
  if (!parsed.ok) return { ok: false, failure: "key_set" };
  const choice = selectKey(parsed.set.keys, kid, alg);
  if (!choice.ok) return { ok: false, failure: choice.problem === "ambiguous_kid" ? "ambiguous_kid" : "unknown_kid" };
  return { ok: true, key: choice.key };
}

/** Checks one client assertion up to (not including) the `jti` replay check. */
export async function verifyClientAssertion(assertion: string, deps: AssertionDeps): Promise<AssertionResult> {
  const decoded = decode(assertion);
  if (!decoded) return { ok: false, failure: "malformed" };
  const { header, payload } = decoded;
  if (!(ALGS as readonly string[]).includes(header.alg)) return { ok: false, failure: "alg" };
  const alg = header.alg as ApiAlg;
  if (typeof header.kid !== "string" || !header.kid) return { ok: false, failure: "missing_kid" };

  const { iss, sub } = payload;
  if (typeof iss !== "string" || iss !== sub || !UUID.test(iss)) return { ok: false, failure: "iss_sub" };
  const client = await deps.loadClient(iss.toLowerCase());
  if (!client || client.revokedAt) return { ok: false, failure: "unknown_client" };
  const clientId = client.id;

  // S2: a jku that isn't exactly the registered URL fails (a pasted set has no URL to match).
  if (header.jku !== undefined && header.jku !== client.jwksUrl) return { ok: false, failure: "jku", clientId };

  const picked = await keyFor(client, header.kid, alg, deps);
  if (!picked.ok) return { ok: false, failure: picked.failure, clientId };

  try {
    // Times are checked below with this server's own window (rules.ts), not the library's.
    jwt.verify(assertion, picked.key.key, { algorithms: [alg], ignoreExpiration: true, ignoreNotBefore: true });
  } catch {
    return { ok: false, failure: "signature", clientId };
  }

  if (!audMatches(payload.aud, deps.tokenUrl)) return { ok: false, failure: "aud", clientId };
  const timeProblem = assertionTimeProblem(payload, deps.now);
  if (timeProblem) return { ok: false, failure: timeProblem, clientId };
  const { jti } = payload;
  if (typeof jti !== "string" || !jti || jti.length > JTI_MAX_LENGTH) return { ok: false, failure: "jti", clientId };

  const exp = payload.exp as number;
  return {
    ok: true,
    client,
    alg,
    claims: { iss, sub: iss, aud: deps.tokenUrl, exp, jti },
    keepUntil: assertionKeepUntil(exp),
  };
}
