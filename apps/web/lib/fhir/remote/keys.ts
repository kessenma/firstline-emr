// lib/fhir/remote/keys.ts
// The pull client's key pair and its signed client assertion (SMART backend services).
//
// Crypto: Node's built-in `crypto` (also in Bun), no new dependency. OpenEMR verifies client
// assertions with RSA keys only (`JsonWebKeySet::getSigningKeyAsPem`: "the key must be RSA"),
// and the Phase 0 test scripts proved RS384 with a 2048-bit RSA key on 8.6.0 and 7.0.0, so that
// is what Firstline makes. `crypto.generateKeyPair` and `createSign` read and write JWKs
// directly, which is all a JOSE library would add here.

import { createPrivateKey, createSign, generateKeyPair, randomUUID } from "node:crypto";
import type { PullCredentials } from "./types";

export const PULL_KEY_ALG = "RS384";

export interface PullKeyPair {
  keyId: string;
  /** Keep encrypted (secrets.ts); never shown. */
  privateJwk: JsonWebKey;
  /** What the admin pastes into OpenEMR (or what registration sends as `jwks`). */
  publicJwk: JsonWebKey & { kid: string; alg: string; use: string };
}

/** A new RSA 2048 key pair for RS384 client assertions. */
export async function generatePullKeyPair(): Promise<PullKeyPair> {
  const { publicKey, privateKey } = await new Promise<{ publicKey: import("node:crypto").KeyObject; privateKey: import("node:crypto").KeyObject }>(
    (resolve, reject) =>
      generateKeyPair("rsa", { modulusLength: 2048 }, (err, publicKey, privateKey) =>
        err ? reject(err) : resolve({ publicKey, privateKey }),
      ),
  );
  const keyId = randomUUID();
  const pub = publicKey.export({ format: "jwk" }) as JsonWebKey;
  const priv = privateKey.export({ format: "jwk" }) as JsonWebKey;
  return {
    keyId,
    privateJwk: { ...priv, kid: keyId, alg: PULL_KEY_ALG } as JsonWebKey,
    publicJwk: { kty: pub.kty, n: pub.n, e: pub.e, kid: keyId, alg: PULL_KEY_ALG, use: "sig" },
  };
}

/** The JWKS document holding one public key (registration body, or what the admin pastes). */
export function jwksOf(publicJwk: PullKeyPair["publicJwk"]): { keys: Array<PullKeyPair["publicJwk"]> } {
  return { keys: [publicJwk] };
}

const b64url = (input: Buffer | string) => Buffer.from(input).toString("base64url");

/**
 * A client assertion for `client_credentials` (RFC 7523): iss = sub = client id, aud = the token
 * URL (OpenEMR checks the token URL as audience), a fresh jti each time (OpenEMR records each jti
 * once per client), valid for 4 minutes.
 */
export function signClientAssertion(creds: PullCredentials, tokenUrl: string, now: Date = new Date()): string {
  const iat = Math.floor(now.getTime() / 1000);
  const header = { alg: PULL_KEY_ALG, kid: creds.keyId, typ: "JWT" };
  const claims = { iss: creds.clientId, sub: creds.clientId, aud: tokenUrl, iat, exp: iat + 240, jti: randomUUID() };
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  // createPrivateKey's JWK input wants only key members; drop kid/alg/use.
  const { kid: _kid, alg: _alg, use: _use, key_ops: _ops, ...keyOnly } = creds.privateJwk as JsonWebKey & {
    kid?: string;
    use?: string;
  };
  const key = createPrivateKey({ key: keyOnly as import("node:crypto").JsonWebKey, format: "jwk" });
  const sig = createSign("RSA-SHA384").update(input).sign(key);
  return `${input}.${b64url(sig)}`;
}
