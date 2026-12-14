// lib/fhir/api/auth/keys.ts
//
// A client's public keys (Phase 7 → RD4, S2): a pasted JWK Set or one JWK, or a set fetched from
// the client's key set URL (jwks.ts). Pure: node:crypto only, no database, no network.
//
//   - Public members only. A key holding a private member (`d`, RSA primes, a symmetric `k`) is
//     refused with "Paste the public key only", in a pasted set and in a fetched one alike.
//   - Every key has a `kid` (at most MAX_KID_LENGTH characters); RSA keys have at least
//     RSA_MIN_BITS; EC keys use P-384. A key whose `alg` or `use` says it isn't for RS384/ES384
//     signatures is refused. At most MAX_KEYS keys in a set; only checked members are stored.
//   - This is the one key-set rule: the token route and the admin routes (admin.ts, when a client
//     is saved) both read sets with `parseKeySet`; the messages here are the panel's words.
//   - Pasted sets (strict): any unusable key or a repeated `kid` refuses the whole set, so the
//     admin sees the problem when saving. Fetched sets (lenient): keys this server can't use are
//     skipped (a hosted set may carry encryption keys); a private member still refuses the set.
//   - Picking the key for an assertion: by `kid` and the `kty` its `alg` needs; none or several →
//     no key (S2).

import { createPublicKey, type KeyObject } from "node:crypto";
import { ALGS, JWKS_MAX_BYTES, RSA_MIN_BITS, type ApiAlg } from "../constants";

/** Members that only a private (or symmetric) key has (RFC 7517/7518). */
const PRIVATE_MEMBERS = ["d", "p", "q", "dp", "dq", "qi", "oth", "k"] as const;
/** Public members kept when a set is stored (only what is checked; certificates are not). */
const PUBLIC_MEMBERS: Record<string, readonly string[]> = {
  RSA: ["kty", "kid", "use", "alg", "key_ops", "n", "e"],
  EC: ["kty", "kid", "use", "alg", "key_ops", "crv", "x", "y"],
};
/** More keys than this in one set is refused (rotation needs two; a few more is plenty). */
export const MAX_KEYS = 10;
/** Longest `kid` accepted. */
export const MAX_KID_LENGTH = 200;

export type KeySetProblem =
  | "not_json"
  | "too_large"
  | "not_a_key_set"
  | "empty"
  | "too_many_keys"
  | "private_key"
  | "missing_kid"
  | "duplicate_kid"
  | "unsupported_key"
  | "wrong_curve"
  | "weak_key"
  | "wrong_alg"
  | "not_for_signing"
  | "bad_key";

const NO_KEYS = 'No keys found. Paste a key set ({ "keys": [...] }) or one key.';

/** Plain words for each problem; the admin panel shows them as they are. Never key material. */
export const KEY_SET_MESSAGES: Record<KeySetProblem, string> = {
  not_json: "The key isn't valid JSON. Paste the public key set (JWKS) or one public key (JWK).",
  too_large: "The key set is too large.",
  not_a_key_set: NO_KEYS,
  empty: NO_KEYS,
  too_many_keys: `A key set can hold at most ${MAX_KEYS} keys.`,
  private_key: "Paste the public key only. This looks like a private key: keep it on the other system.",
  missing_kid: "Each key needs a key id (kid).",
  duplicate_kid: "Two keys have the same key id (kid).",
  unsupported_key: `Use an RSA key (${RSA_MIN_BITS} bits or more) or an EC key on curve P-384.`,
  wrong_curve: "EC keys must use curve P-384.",
  weak_key: `RSA keys must be at least ${RSA_MIN_BITS} bits.`,
  wrong_alg: `A key's alg must be ${ALGS.join(" or ")}.`,
  not_for_signing: "A key's use must be sig.",
  bad_key: "This key can't be read. Check that it was copied whole.",
};

/** One usable public key. */
export interface ClientKey {
  kid: string;
  kty: "RSA" | "EC";
  /** The `alg` the key says it is for, when it says. */
  alg?: ApiAlg;
  key: KeyObject;
  /** RSA modulus bits, or 384 for P-384. */
  bits: number;
}

export interface KeySet {
  keys: ClientKey[];
  /** The set as stored: public members only, in the order given. */
  jwks: { keys: Array<Record<string, unknown>> };
}

export type KeySetResult = { ok: true; set: KeySet } | { ok: false; problem: KeySetProblem; message: string };

function fail(problem: KeySetProblem): KeySetResult {
  return { ok: false, problem, message: KEY_SET_MESSAGES[problem] };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** True when a JWK carries any private or symmetric member. */
export function hasPrivateMember(jwk: Record<string, unknown>): boolean {
  return PRIVATE_MEMBERS.some((m) => m in jwk);
}

/** The `kty` an algorithm needs. */
export function ktyForAlg(alg: string): "RSA" | "EC" | null {
  if (alg === "RS384") return "RSA";
  if (alg === "ES384") return "EC";
  return null;
}

type OneKey = { ok: true; key: ClientKey; jwk: Record<string, unknown> } | { ok: false; problem: KeySetProblem };

function readKey(jwk: Record<string, unknown>): OneKey {
  if (hasPrivateMember(jwk)) return { ok: false, problem: "private_key" };
  const kty = jwk.kty;
  if (kty !== "RSA" && kty !== "EC") return { ok: false, problem: "unsupported_key" };
  if (typeof jwk.kid !== "string" || !jwk.kid.trim() || jwk.kid.length > MAX_KID_LENGTH) {
    return { ok: false, problem: "missing_kid" };
  }
  if (jwk.use !== undefined && jwk.use !== "sig") return { ok: false, problem: "not_for_signing" };
  if (jwk.alg !== undefined && !(ALGS as readonly unknown[]).includes(jwk.alg)) return { ok: false, problem: "wrong_alg" };
  if (jwk.alg !== undefined && ktyForAlg(jwk.alg as string) !== kty) return { ok: false, problem: "wrong_alg" };
  if (kty === "EC" && jwk.crv !== "P-384") return { ok: false, problem: "wrong_curve" };
  const kept: Record<string, unknown> = {};
  for (const m of PUBLIC_MEMBERS[kty]) if (m in jwk) kept[m] = jwk[m];
  let key: KeyObject;
  try {
    // Only the members createPublicKey needs: x5c and friends aren't checked here.
    const material = kty === "RSA" ? { kty, n: jwk.n, e: jwk.e } : { kty, crv: jwk.crv, x: jwk.x, y: jwk.y };
    key = createPublicKey({ key: material as never, format: "jwk" });
  } catch {
    return { ok: false, problem: "bad_key" };
  }
  const details = key.asymmetricKeyDetails ?? {};
  let bits: number;
  if (kty === "RSA") {
    bits = details.modulusLength ?? 0;
    if (key.asymmetricKeyType !== "rsa") return { ok: false, problem: "unsupported_key" };
    if (bits < RSA_MIN_BITS) return { ok: false, problem: "weak_key" };
  } else {
    if (key.asymmetricKeyType !== "ec") return { ok: false, problem: "unsupported_key" };
    if (details.namedCurve !== "secp384r1") return { ok: false, problem: "wrong_curve" };
    bits = 384;
  }
  return {
    ok: true,
    key: { kid: jwk.kid, kty, alg: jwk.alg as ApiAlg | undefined, key, bits },
    jwk: kept,
  };
}

/**
 * Reads a key set: a JWK Set object, one JWK, or either as JSON text. `strict` (pasted sets)
 * refuses the whole set for any unusable key or repeated `kid`; otherwise (fetched sets) such keys
 * are skipped and a repeated `kid` is left for `selectKey` to refuse. A private member always
 * refuses the set.
 */
export function parseKeySet(input: unknown, opts: { strict: boolean }): KeySetResult {
  let value = input;
  if (typeof value === "string") {
    if (Buffer.byteLength(value, "utf8") > JWKS_MAX_BYTES) return fail("too_large");
    try {
      value = JSON.parse(value);
    } catch {
      return fail("not_json");
    }
  } else if (isObject(value)) {
    let size: number;
    try {
      size = Buffer.byteLength(JSON.stringify(value), "utf8");
    } catch {
      return fail("not_a_key_set");
    }
    if (size > JWKS_MAX_BYTES) return fail("too_large");
  }
  if (!isObject(value)) return fail("not_a_key_set");
  let list: unknown[];
  if (Array.isArray(value.keys)) list = value.keys;
  else if (typeof value.kty === "string") list = [value];
  else return fail("not_a_key_set");
  if (!list.length) return fail("empty");
  if (list.length > MAX_KEYS) return fail("too_many_keys");
  // A private member anywhere refuses the set first, in both modes: whoever holds it has leaked
  // it, and the admin must hear that before any other problem with the set.
  if (list.some((item) => isObject(item) && hasPrivateMember(item))) return fail("private_key");

  const keys: ClientKey[] = [];
  const stored: Array<Record<string, unknown>> = [];
  const kids = new Set<string>();
  for (const item of list) {
    if (!isObject(item)) {
      if (opts.strict) return fail("bad_key");
      continue;
    }
    const one = readKey(item);
    if (!one.ok) {
      if (opts.strict) return fail(one.problem);
      continue;
    }
    if (kids.has(one.key.kid) && opts.strict) return fail("duplicate_kid");
    kids.add(one.key.kid);
    keys.push(one.key);
    stored.push(one.jwk);
  }
  if (!keys.length) return opts.strict ? fail("empty") : fail("unsupported_key");
  return { ok: true, set: { keys, jwks: { keys: stored } } };
}

export type KeyChoice =
  | { ok: true; key: ClientKey }
  | { ok: false; problem: "unknown_kid" | "ambiguous_kid" | "alg_mismatch" };

/**
 * The key an assertion names (S2): same `kid`, the `kty` the header's `alg` needs, and an `alg`
 * member (if any) equal to it. None → unknown_kid (the caller may refetch a URL set once);
 * several → ambiguous_kid.
 */
export function selectKey(keys: readonly ClientKey[], kid: string, alg: ApiAlg): KeyChoice {
  const kty = ktyForAlg(alg);
  const byKid = keys.filter((k) => k.kid === kid);
  const matches = byKid.filter((k) => k.kty === kty);
  if (matches.length > 1) return { ok: false, problem: "ambiguous_kid" };
  if (matches.length === 0) return { ok: false, problem: byKid.length ? "alg_mismatch" : "unknown_kid" };
  const key = matches[0];
  if (key.alg && key.alg !== alg) return { ok: false, problem: "alg_mismatch" };
  return { ok: true, key };
}
