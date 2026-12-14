// lib/fhir/api/auth/testKeys.ts
//
// Test helpers for the token route (P7-A) and the packages that call it: key pairs made at run
// time and client assertions signed with them. Never used by app code; no key is stored anywhere.

import { generateKeyPairSync, randomUUID, type KeyObject } from "node:crypto";
import jwt from "jsonwebtoken";
import type { ApiAlg } from "../constants";

export interface TestKey {
  kid: string;
  alg: ApiAlg | "RS256";
  privateKey: KeyObject;
  /** The public JWK, with kid (and alg unless `noAlg`). */
  publicJwk: Record<string, unknown>;
}

/** A fresh key pair: RS384/RS256 → RSA (2048 bits unless `bits`), ES384 → EC P-384. */
export function makeTestKey(alg: ApiAlg | "RS256", opts: { kid?: string; bits?: number; curve?: string; noAlg?: boolean } = {}): TestKey {
  const kid = opts.kid ?? `test-${alg.toLowerCase()}-${randomUUID().slice(0, 8)}`;
  const pair =
    alg === "ES384"
      ? generateKeyPairSync("ec", { namedCurve: opts.curve ?? "P-384" })
      : generateKeyPairSync("rsa", { modulusLength: opts.bits ?? 2048 });
  const publicJwk: Record<string, unknown> = { ...pair.publicKey.export({ format: "jwk" }), kid };
  if (!opts.noAlg && alg !== "RS256") publicJwk.alg = alg;
  return { kid, alg, privateKey: pair.privateKey, publicJwk };
}

/** The private JWK (to test that a pasted private key is refused). */
export function privateJwk(key: TestKey): Record<string, unknown> {
  return { ...key.privateKey.export({ format: "jwk" }), kid: key.kid };
}

export interface AssertionOptions {
  clientId: string;
  tokenUrl: string;
  /** Seconds since the epoch; default now. */
  now?: number;
  /** Lifetime in seconds; default 120. */
  lifetimeS?: number;
  jti?: string;
  /** Header and claim overrides (null removes a claim). */
  header?: Record<string, unknown>;
  claims?: Record<string, unknown>;
  /** Sign with another algorithm than the key's (to test refusals). */
  alg?: string;
}

/** A signed client assertion (S2) for `key`. */
export function signAssertion(key: TestKey, o: AssertionOptions): string {
  const now = o.now ?? Math.floor(Date.now() / 1000);
  const claims: Record<string, unknown> = {
    iss: o.clientId,
    sub: o.clientId,
    aud: o.tokenUrl,
    exp: now + (o.lifetimeS ?? 120),
    iat: now,
    jti: o.jti ?? randomUUID(),
    ...o.claims,
  };
  for (const [k, v] of Object.entries(claims)) if (v === null) delete claims[k];
  return jwt.sign(claims, key.privateKey, {
    algorithm: (o.alg ?? key.alg) as jwt.Algorithm,
    header: { alg: (o.alg ?? key.alg) as jwt.Algorithm, typ: "JWT", kid: key.kid, ...o.header },
  });
}
