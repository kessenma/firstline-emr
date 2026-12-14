// Key set parsing (Phase 7 → RD4, S2). Keys are generated at run time.
import { describe, expect, test } from "bun:test";
import { JWKS_MAX_BYTES } from "../constants";
import { hasPrivateMember, MAX_KEYS, MAX_KID_LENGTH, parseKeySet, selectKey } from "./keys";
import { makeTestKey, privateJwk } from "./testKeys";

const ec = makeTestKey("ES384");
const rsa = makeTestKey("RS384");

describe("parseKeySet (pasted, strict)", () => {
  test("a JWK Set with an RSA and an EC key", () => {
    const r = parseKeySet({ keys: [ec.publicJwk, rsa.publicJwk] }, { strict: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.set.keys.map((k) => [k.kid, k.kty, k.bits])).toEqual([
      [ec.kid, "EC", 384],
      [rsa.kid, "RSA", 2048],
    ]);
    expect(r.set.jwks.keys).toHaveLength(2);
  });

  test("one JWK is stored as a set; JSON text works; only public members are kept", () => {
    const r = parseKeySet(JSON.stringify({ ...ec.publicJwk, extra: "dropped" }), { strict: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.set.jwks.keys[0]).sort()).toEqual(["alg", "crv", "kid", "kty", "x", "y"]);
  });

  test("a private key is refused, in strict and lenient mode", () => {
    for (const strict of [true, false]) {
      for (const k of [ec, rsa]) {
        const r = parseKeySet({ keys: [privateJwk(k)] }, { strict });
        expect(r.ok ? "ok" : r.problem).toBe("private_key");
        if (!r.ok) expect(r.message).toContain("Paste the public key only");
      }
    }
    // A symmetric key counts as private too.
    expect(hasPrivateMember({ kty: "oct", k: "c2hvcnQ" })).toBe(true);
    const mixed = parseKeySet({ keys: [rsa.publicJwk, privateJwk(ec)] }, { strict: false });
    expect(mixed.ok ? "ok" : mixed.problem).toBe("private_key");
  });

  test("refusals: kid missing or repeated, weak RSA, other curves, enc keys, other algs", () => {
    const problem = (input: unknown) => {
      const r = parseKeySet(input, { strict: true });
      return r.ok ? "ok" : r.problem;
    };
    const { kid: _kid, ...noKid } = ec.publicJwk;
    expect(problem({ keys: [noKid] })).toBe("missing_kid");
    expect(problem({ keys: [ec.publicJwk, { ...rsa.publicJwk, kid: ec.kid }] })).toBe("duplicate_kid");
    expect(problem({ keys: [makeTestKey("RS384", { bits: 1024 }).publicJwk] })).toBe("weak_key");
    expect(problem({ keys: [makeTestKey("ES384", { curve: "P-256", noAlg: true }).publicJwk] })).toBe("wrong_curve");
    expect(problem({ keys: [{ ...ec.publicJwk, use: "enc" }] })).toBe("not_for_signing");
    expect(problem({ keys: [{ ...rsa.publicJwk, alg: "RS256" }] })).toBe("wrong_alg");
    expect(problem({ keys: [{ ...rsa.publicJwk, alg: "ES384" }] })).toBe("wrong_alg");
    expect(problem({ keys: [{ kty: "OKP", crv: "Ed25519", kid: "x", x: "AA" }] })).toBe("unsupported_key");
    expect(problem({ keys: [{ ...ec.publicJwk, x: "AA" }] })).toBe("bad_key");
    expect(problem({ keys: [] })).toBe("empty");
    expect(problem({ nothing: true })).toBe("not_a_key_set");
    expect(problem("{not json")).toBe("not_json");
    expect(problem("x".repeat(JWKS_MAX_BYTES + 1))).toBe("too_large");
    expect(problem({ keys: Array.from({ length: 21 }, () => ec.publicJwk) })).toBe("too_many_keys");
  });
});

describe("parseKeySet (the rules the admin save shares)", () => {
  test("at most MAX_KEYS keys, a kid of at most MAX_KID_LENGTH, a private key named first", () => {
    const problem = (input: unknown) => {
      const r = parseKeySet(input, { strict: true });
      return r.ok ? "ok" : r.problem;
    };
    const ten = Array.from({ length: MAX_KEYS }, (_, i) => ({ ...ec.publicJwk, kid: `k${i}` }));
    expect(problem({ keys: ten })).toBe("ok");
    expect(problem({ keys: [...ten, { ...ec.publicJwk, kid: "one-more" }] })).toBe("too_many_keys");
    expect(problem({ keys: [{ ...ec.publicJwk, kid: "k".repeat(MAX_KID_LENGTH) }] })).toBe("ok");
    expect(problem({ keys: [{ ...ec.publicJwk, kid: "k".repeat(MAX_KID_LENGTH + 1) }] })).toBe("missing_kid");
    // Whatever else is wrong, a private key is what the admin hears.
    expect(problem({ keys: [{ kid: "same" }, { kid: "same" }, privateJwk(rsa)] })).toBe("private_key");
    expect(problem({ keys: ["not a key", ec.publicJwk] })).toBe("bad_key");
  });

  test("certificate members are not stored (only what is checked)", () => {
    const r = parseKeySet({ keys: [{ ...rsa.publicJwk, x5c: ["made-up"], x5t: "made-up" }] }, { strict: true });
    expect(r.ok).toBe(true);
    if (r.ok) expect(Object.keys(r.set.jwks.keys[0]).sort()).toEqual(["alg", "e", "kid", "kty", "n"]);
  });
});

describe("parseKeySet (fetched, lenient)", () => {
  test("unusable keys are skipped; a repeated kid is kept for selectKey to refuse", () => {
    const enc = { ...makeTestKey("RS384").publicJwk, use: "enc" };
    const r = parseKeySet({ keys: [enc, ec.publicJwk, { ...ec.publicJwk }] }, { strict: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.set.keys.map((k) => k.kid)).toEqual([ec.kid, ec.kid]);
    expect(selectKey(r.set.keys, ec.kid, "ES384")).toEqual({ ok: false, problem: "ambiguous_kid" });
  });

  test("nothing usable left", () => {
    const r = parseKeySet({ keys: [{ kty: "oct-ish", kid: "a" }] }, { strict: false });
    expect(r.ok ? "ok" : r.problem).toBe("unsupported_key");
  });
});

describe("selectKey", () => {
  const set = parseKeySet({ keys: [ec.publicJwk, rsa.publicJwk] }, { strict: true });
  const keys = set.ok ? set.set.keys : [];

  test("by kid and the kty the alg needs", () => {
    const a = selectKey(keys, ec.kid, "ES384");
    expect(a.ok && a.key.kid).toBe(ec.kid);
    const b = selectKey(keys, rsa.kid, "RS384");
    expect(b.ok && b.key.kty).toBe("RSA");
  });

  test("unknown kid, or a kid whose key is of the other type", () => {
    expect(selectKey(keys, "nope", "ES384")).toEqual({ ok: false, problem: "unknown_kid" });
    expect(selectKey(keys, ec.kid, "RS384")).toEqual({ ok: false, problem: "alg_mismatch" });
  });
});
