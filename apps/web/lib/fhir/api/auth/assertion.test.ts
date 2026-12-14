// Client assertion checks (Phase 7 → RD5, S2): every failure is a named refusal; keys are made
// at run time; the client row and key set URL are stand-ins.
import { describe, expect, test } from "bun:test";
import { createSign, randomUUID } from "node:crypto";
import { verifyClientAssertion, type AssertionClient, type AssertionDeps } from "./assertion";
import { parseKeySet } from "./keys";
import type { UrlKeysResult } from "./jwks";
import { makeTestKey, signAssertion, type TestKey } from "./testKeys";

const TOKEN_URL = "https://firstline.example.test/api/fhir/auth/token";
const JWKS_URL = "https://keys.example.test/jwks.json";
const NOW = new Date("2026-12-14T12:00:00Z");
const NOW_S = Math.floor(NOW.getTime() / 1000);

const ec = makeTestKey("ES384");
const rsa = makeTestKey("RS384");
const rs256 = makeTestKey("RS256");

function client(over: Partial<AssertionClient> = {}): AssertionClient {
  return {
    id: randomUUID(),
    revokedAt: null,
    jwks: { keys: [ec.publicJwk, rsa.publicJwk, rs256.publicJwk] },
    jwksUrl: null,
    allowPrivateAddress: false,
    ...over,
  };
}

function deps(c: AssertionClient | null, urlSets: Array<TestKey[]> = []): AssertionDeps & { fetches: number } {
  const state = { fetches: 0 };
  return {
    tokenUrl: TOKEN_URL,
    now: NOW,
    loadClient: async (id) => (c && c.id === id ? c : null),
    // Call n answers urlSets[n-1] (the last one repeats); the first answer counts as cached.
    urlKeys: async (_url, opts): Promise<UrlKeysResult> => {
      state.fetches++;
      const set = urlSets[Math.min(state.fetches - 1, urlSets.length - 1)];
      if (!set) return { ok: false, problem: "fetch_failed" };
      const parsed = parseKeySet({ keys: set.map((k) => k.publicJwk) }, { strict: false });
      if (!parsed.ok) return { ok: false, problem: parsed.problem };
      return { ok: true, keys: parsed.set.keys, fromCache: state.fetches === 1 && !opts.refresh };
    },
    get fetches() {
      return state.fetches;
    },
  };
}

async function failure(c: AssertionClient | null, assertion: string, d = deps(c)) {
  const r = await verifyClientAssertion(assertion, d);
  return r.ok ? "ok" : r.failure;
}

const sign = (key: TestKey, c: AssertionClient, o: Partial<Parameters<typeof signAssertion>[1]> = {}) =>
  signAssertion(key, { clientId: c.id, tokenUrl: TOKEN_URL, now: NOW_S, ...o });

describe("verifyClientAssertion", () => {
  test("ES384 and RS384 assertions pass; the jti is kept until exp + leeway", async () => {
    const c = client();
    for (const key of [ec, rsa]) {
      const r = await verifyClientAssertion(sign(key, c, { jti: "made-up-jti" }), deps(c));
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.client.id).toBe(c.id);
        expect(r.claims.jti).toBe("made-up-jti");
        expect(r.keepUntil.getTime()).toBe((NOW_S + 120 + 60) * 1000);
      }
    }
  });

  test("other algorithms are refused: RS256, HS256, none", async () => {
    const c = client();
    expect(await failure(c, sign(rs256, c))).toBe("alg");
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const claims = b64({ iss: c.id, sub: c.id, aud: TOKEN_URL, exp: NOW_S + 60, jti: "x" });
    expect(await failure(c, `${b64({ alg: "none", kid: ec.kid })}.${claims}.`)).toBe("alg");
    expect(await failure(c, `${b64({ alg: "HS256", kid: ec.kid })}.${claims}.c2ln`)).toBe("alg");
    // An assertion claiming RS384 but signed with the RSA key under RS256 doesn't verify.
    const signer = createSign("RSA-SHA256");
    signer.update(`${b64({ alg: "RS384", kid: rsa.kid })}.${claims}`);
    const forged = `${b64({ alg: "RS384", kid: rsa.kid })}.${claims}.${signer.sign(rsa.privateKey).toString("base64url")}`;
    expect(await failure(c, forged)).toBe("signature");
  });

  test("malformed, missing kid, iss/sub", async () => {
    const c = client();
    expect(await failure(c, "not-a-jwt")).toBe("malformed");
    expect(await failure(c, "a.b.c")).toBe("malformed");
    expect(await failure(c, sign(ec, c, { header: { kid: undefined } }))).toBe("missing_kid");
    expect(await failure(c, sign(ec, c, { claims: { sub: randomUUID() } }))).toBe("iss_sub");
    expect(await failure(c, sign(ec, c, { claims: { iss: "not-a-uuid", sub: "not-a-uuid" } }))).toBe("iss_sub");
  });

  test("unknown and revoked clients", async () => {
    const c = client();
    expect(await failure(null, sign(ec, c))).toBe("unknown_client");
    expect(await failure(client({ id: c.id, revokedAt: NOW }), sign(ec, c))).toBe("unknown_client");
  });

  test("aud must be the token URL exactly (an array holding it is fine)", async () => {
    const c = client();
    expect(await failure(c, sign(ec, c, { claims: { aud: `${TOKEN_URL}/` } }))).toBe("aud");
    expect(await failure(c, sign(ec, c, { claims: { aud: "https://other.example.test/token" } }))).toBe("aud");
    expect(await failure(c, sign(ec, c, { claims: { aud: null } }))).toBe("aud");
    expect(await failure(c, sign(ec, c, { claims: { aud: [TOKEN_URL] } }))).toBe("ok");
  });

  test("exp: expired, too far ahead, within the clock leeway", async () => {
    const c = client();
    expect(await failure(c, sign(ec, c, { now: NOW_S - 200, lifetimeS: 120 }))).toBe("expired");
    expect(await failure(c, sign(ec, c, { lifetimeS: 301 + 60 }))).toBe("too_far");
    expect(await failure(c, sign(ec, c, { lifetimeS: 300 }))).toBe("ok");
    // exp 30 s ago: within the 60 s leeway for the other server's clock.
    expect(await failure(c, sign(ec, c, { now: NOW_S - 90, lifetimeS: 60 }))).toBe("ok");
    expect(await failure(c, sign(ec, c, { claims: { exp: null } }))).toBe("expired");
    expect(await failure(c, sign(ec, c, { claims: { nbf: NOW_S + 600 } }))).toBe("not_yet");
  });

  test("jti required", async () => {
    const c = client();
    expect(await failure(c, sign(ec, c, { claims: { jti: null } }))).toBe("jti");
    expect(await failure(c, sign(ec, c, { jti: "x".repeat(256) }))).toBe("jti");
  });

  test("key choice: unknown kid; a key of another client with the same kid fails the signature", async () => {
    const c = client();
    expect(await failure(c, sign(makeTestKey("ES384"), c))).toBe("unknown_kid");
    const impostor = makeTestKey("ES384", { kid: ec.kid });
    expect(await failure(c, sign(impostor, c))).toBe("signature");
    // kid of the EC key, signed as RS384: no RSA key has that kid.
    expect(await failure(c, sign({ ...rsa, kid: ec.kid }, c))).toBe("unknown_kid");
  });

  test("key rotation with a pasted set: old and new keys both work", async () => {
    const oldKey = makeTestKey("ES384");
    const newKey = makeTestKey("ES384");
    const c = client({ jwks: { keys: [oldKey.publicJwk, newKey.publicJwk] } });
    expect(await failure(c, sign(oldKey, c))).toBe("ok");
    expect(await failure(c, sign(newKey, c))).toBe("ok");
  });

  test("jku must equal the registered key set URL; a pasted set takes no jku", async () => {
    const pasted = client();
    expect(await failure(pasted, sign(ec, pasted, { header: { jku: JWKS_URL } }))).toBe("jku");
    const hosted = client({ jwks: null, jwksUrl: JWKS_URL });
    expect(await failure(hosted, sign(ec, hosted, { header: { jku: JWKS_URL } }), deps(hosted, [[ec]]))).toBe("ok");
    expect(await failure(hosted, sign(ec, hosted, { header: { jku: `${JWKS_URL}?v=2` } }), deps(hosted, [[ec]]))).toBe("jku");
  });

  test("key set URL: an unknown kid refetches once (rotation); still unknown fails", async () => {
    const hosted = client({ jwks: null, jwksUrl: JWKS_URL });
    const rotated = makeTestKey("ES384");
    // First answer (served from cache) lacks the new key; the refetch has it.
    const d = deps(hosted, [[ec], [ec, rotated]]);
    expect(await failure(hosted, sign(rotated, hosted), d)).toBe("ok");
    expect(d.fetches).toBe(2);
    const d2 = deps(hosted, [[ec], [ec]]);
    expect(await failure(hosted, sign(rotated, hosted), d2)).toBe("unknown_kid");
    expect(d2.fetches).toBe(2);
    expect(await failure(hosted, sign(ec, hosted), deps(hosted, []))).toBe("key_fetch");
  });

  test("a hosted set with two keys under one kid and type is refused", async () => {
    const hosted = client({ jwks: null, jwksUrl: JWKS_URL });
    const twin = makeTestKey("ES384", { kid: ec.kid });
    expect(await failure(hosted, sign(ec, hosted), deps(hosted, [[ec, twin]]))).toBe("ambiguous_kid");
  });

  test("failures after the client is known carry its id (usage counts); before, none", async () => {
    const c = client();
    const known = await verifyClientAssertion(sign(ec, c, { claims: { aud: "x" } }), deps(c));
    expect(known.ok ? null : known.clientId).toBe(c.id);
    const unknown = await verifyClientAssertion(sign(ec, c), deps(null));
    expect(unknown.ok ? "x" : unknown.clientId).toBeUndefined();
  });
});
