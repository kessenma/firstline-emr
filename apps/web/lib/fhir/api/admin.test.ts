// The pure parts of the API client admin (admin.ts): key set checks (public only, kid, sizes,
// curves), the key set URL address rules (same as the OpenEMR connection, D12), request parsing
// (Q131 confirm, Q132 types, missions) and the view (no key material). Keys are made at run time.
import { describe, expect, test } from "bun:test";
import { createHash, generateKeyPairSync } from "node:crypto";
import {
  apiUrls,
  checkFetchedKeySet,
  checkKeySet,
  checkKeySetUrl,
  fetchKeySetOnce,
  jwkThumbprint,
  KEY_MESSAGES,
  keyHintOf,
  MAX_KEYS,
  parseApiClientRequest,
  toApiClientView,
} from "./admin";
import { JobApiError } from "../jobs/confirm";
import { parseKeySet } from "./auth/keys";
import type { FhirApiClientRow } from "@/db/schema/dataExchange";

const M1 = "00000000-0000-4000-8000-0000000000a1";

function ecPair() {
  return generateKeyPairSync("ec", { namedCurve: "P-384" });
}
const ecPublic = (kid: string) => ({ ...(ecPair().publicKey.export({ format: "jwk" }) as Record<string, unknown>), kid });
const rsaPublic = (kid: string, bits = 2048) => ({
  ...(generateKeyPairSync("rsa", { modulusLength: bits }).publicKey.export({ format: "jwk" }) as Record<string, unknown>),
  kid,
});

describe("checkKeySet", () => {
  test("a set of one EC P-384 and one RSA 2048 key passes, public members only", () => {
    const r = checkKeySet({ keys: [{ ...ecPublic("a"), alg: "ES384", use: "sig", extra: "dropped" }, rsaPublic("b")] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.jwks.keys.map((k) => k.kid)).toEqual(["a", "b"]);
    expect(Object.keys(r.jwks.keys[0]).sort()).toEqual(["alg", "crv", "kid", "kty", "use", "x", "y"]);
    expect(Object.keys(r.jwks.keys[1]).sort()).toEqual(["e", "kid", "kty", "n"]);
  });

  test("one JWK (not a set) is taken as a set of one; pasted text works too", () => {
    const one = ecPublic("solo");
    const r = checkKeySet(JSON.stringify(one));
    expect(r.ok && r.jwks.keys.length).toBe(1);
  });

  test("a private key is refused, whatever else is wrong with the set", () => {
    const priv = { ...(ecPair().privateKey.export({ format: "jwk" }) as Record<string, unknown>), kid: "p" };
    expect(checkKeySet({ keys: [priv] })).toEqual({ ok: false, message: KEY_MESSAGES.privateKey });
    const rsaPriv = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ format: "jwk" }) as Record<string, unknown>;
    expect(checkKeySet({ keys: [{ kid: "same" }, { kid: "same" }, rsaPriv] })).toEqual({ ok: false, message: KEY_MESSAGES.privateKey });
    // A shared secret (symmetric key) counts too.
    expect(checkKeySet({ kty: "oct", k: "c2hvcnQ", kid: "s" })).toEqual({ ok: false, message: KEY_MESSAGES.privateKey });
  });

  test("refusals: no keys, bad JSON, kid missing or twice, curve, RSA size, alg, use, too many, unreadable", () => {
    expect(checkKeySet("{nope")).toEqual({ ok: false, message: KEY_MESSAGES.notJson });
    expect(checkKeySet({ keys: [] })).toEqual({ ok: false, message: KEY_MESSAGES.noKeys });
    expect(checkKeySet([])).toEqual({ ok: false, message: KEY_MESSAGES.noKeys });
    const { kid: _k, ...noKid } = ecPublic("x");
    expect(checkKeySet({ keys: [noKid] })).toEqual({ ok: false, message: KEY_MESSAGES.needKid });
    expect(checkKeySet({ keys: [ecPublic("d"), ecPublic("d")] })).toEqual({ ok: false, message: KEY_MESSAGES.duplicateKid });
    const p256 = { ...(generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "jwk" }) as object), kid: "c" };
    expect(checkKeySet(p256)).toEqual({ ok: false, message: KEY_MESSAGES.curve });
    expect(checkKeySet(rsaPublic("small", 1024))).toEqual({ ok: false, message: KEY_MESSAGES.rsaSize });
    expect(checkKeySet({ ...ecPublic("a"), alg: "RS256" })).toEqual({ ok: false, message: KEY_MESSAGES.alg });
    expect(checkKeySet({ ...rsaPublic("a"), alg: "ES384" })).toEqual({ ok: false, message: KEY_MESSAGES.alg });
    expect(checkKeySet({ ...ecPublic("a"), use: "enc" })).toEqual({ ok: false, message: KEY_MESSAGES.use });
    expect(checkKeySet({ kty: "OKP", crv: "Ed25519", x: "AA", kid: "o" })).toEqual({ ok: false, message: KEY_MESSAGES.kty });
    const many = Array.from({ length: MAX_KEYS + 1 }, (_, i) => ({ kty: "EC", kid: `k${i}` }));
    expect(checkKeySet({ keys: many })).toEqual({ ok: false, message: KEY_MESSAGES.tooMany });
    expect(checkKeySet({ kty: "EC", crv: "P-384", x: "AA", y: "AA", kid: "bad" })).toEqual({ ok: false, message: KEY_MESSAGES.unreadable });
    expect(checkKeySet("x".repeat(70_000))).toEqual({ ok: false, message: KEY_MESSAGES.tooLarge });
  });

  test("no message repeats key material", () => {
    const priv = ecPair().privateKey.export({ format: "jwk" }) as Record<string, string>;
    const r = checkKeySet({ keys: [{ ...priv, kid: "p" }] });
    expect(r.ok).toBe(false);
    if (!r.ok) for (const v of [priv.d, priv.x, priv.y]) expect(r.message).not.toContain(v);
  });
});

describe("one key rule with the token route (auth/keys.ts)", () => {
  test("a pasted set is accepted here exactly when the token route's strict parser accepts it", () => {
    const priv = { ...(ecPair().privateKey.export({ format: "jwk" }) as Record<string, unknown>), kid: "p" };
    const inputs: unknown[] = [
      { keys: [ecPublic("a"), rsaPublic("b")] },
      { keys: [ecPublic("d"), ecPublic("d")] },
      { keys: [priv] },
      { keys: [{ ...ecPublic("a"), use: "enc" }] },
      { keys: [{ ...ecPublic("x"), kid: "x".repeat(201) }] },
      { keys: Array.from({ length: 11 }, (_, i) => ecPublic(`k${i}`)) },
      rsaPublic("small", 1024),
      "{nope",
    ];
    for (const input of inputs) {
      const strict = parseKeySet(input, { strict: true });
      const here = checkKeySet(input);
      expect(here.ok).toBe(strict.ok);
      if (!here.ok && !strict.ok) expect(here.message).toBe(strict.message);
    }
  });

  test("a fetched set is read as at token time: unusable keys skipped, a private key or a repeated kid refused", () => {
    const enc = { ...rsaPublic("enc"), use: "enc" };
    expect(checkFetchedKeySet({ keys: [enc, ecPublic("sig")] })).toEqual({ ok: true });
    expect(checkFetchedKeySet({ keys: [enc] })).toEqual({ ok: false, message: KEY_MESSAGES.kty });
    const priv = { ...(ecPair().privateKey.export({ format: "jwk" }) as Record<string, unknown>), kid: "p" };
    expect(checkFetchedKeySet({ keys: [ecPublic("sig"), priv] })).toEqual({ ok: false, message: KEY_MESSAGES.privateKey });
    expect(checkFetchedKeySet({ keys: [ecPublic("same"), ecPublic("same")] })).toEqual({ ok: false, message: KEY_MESSAGES.duplicateKid });
  });
});

describe("thumbprints", () => {
  test("RFC 7638: required members only, sorted, no spaces; kid, alg and member order don't matter", () => {
    const key = rsaPublic("one");
    const canonical = `{"e":${JSON.stringify(key.e)},"kty":"RSA","n":${JSON.stringify(key.n)}}`;
    const expected = createHash("sha256").update(canonical).digest("base64url");
    expect(jwkThumbprint(key)).toBe(expected);
    expect(jwkThumbprint({ n: key.n, alg: "RS384", kid: "other", e: key.e, kty: "RSA" })).toBe(expected);
    const ec = ecPublic("two");
    expect(jwkThumbprint(ec)).toBe(
      createHash("sha256").update(`{"crv":"P-384","kty":"EC","x":${JSON.stringify(ec.x)},"y":${JSON.stringify(ec.y)}}`).digest("base64url"),
    );
    expect(jwkThumbprint(ec)).not.toBe(expected);
  });

  test("the hint is short prefixes, one per key, and never the key", () => {
    const a = ecPublic("a");
    const b = rsaPublic("b");
    const hint = keyHintOf({ keys: [a, b] })!;
    const parts = hint.split(", ");
    expect(parts.length).toBe(2);
    expect(parts.every((p) => p.length === 8)).toBe(true);
    expect(hint).not.toContain(String(a.x).slice(0, 12));
    expect(keyHintOf(null)).toBeNull();
  });
});

describe("checkKeySetUrl (D12 rules)", () => {
  test("https public address passes and keeps its path and query", () => {
    expect(checkKeySetUrl("https://reader.example.org/.well-known/jwks.json?v=2", false, "production")).toEqual({
      ok: true,
      url: "https://reader.example.org/.well-known/jwks.json?v=2",
    });
  });

  test("http, loopback, link-local, credentials and private (without the tick) are refused", () => {
    const refused = (u: string, allow = false) => checkKeySetUrl(u, allow, "production").ok;
    expect(refused("http://reader.example.org/jwks")).toBe(false);
    expect(refused("https://127.0.0.1/jwks")).toBe(false);
    expect(refused("https://localhost/jwks")).toBe(false);
    expect(refused("https://[fe80::1]/jwks")).toBe(false);
    expect(refused("https://user:pw@reader.example.org/jwks")).toBe(false);
    expect(refused("https://10.1.2.3/jwks")).toBe(false);
    expect(refused("https://10.1.2.3/jwks", true)).toBe(true);
    expect(refused("not a url")).toBe(false);
    expect(refused("")).toBe(false);
  });

  test("localhost http works outside production only (the local test stack)", () => {
    expect(checkKeySetUrl("http://localhost:9999/jwks", false, "development").ok).toBe(true);
    expect(checkKeySetUrl("http://localhost:9999/jwks", false, "production").ok).toBe(false);
  });
});

describe("fetchKeySetOnce", () => {
  test("reads a key set once; a redirect, an error status or non-JSON is a 400; too large is refused", async () => {
    const jwks = { keys: [ecPublic("hosted")] };
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch(req) {
        const p = new URL(req.url).pathname;
        if (p === "/jwks") return Response.json(jwks);
        if (p === "/moved") return new Response(null, { status: 302, headers: { Location: "/jwks" } });
        if (p === "/text") return new Response("hello");
        if (p === "/big") return new Response("x".repeat(100_000));
        return new Response("no", { status: 404 });
      },
    });
    try {
      const base = `http://localhost:${server.port}`;
      expect(await fetchKeySetOnce(`${base}/jwks`, false)).toEqual(jwks);
      for (const path of ["/moved", "/text", "/missing"]) {
        const err = await fetchKeySetOnce(`${base}${path}`, false).catch((e) => e);
        expect(err).toBeInstanceOf(JobApiError);
        expect((err as JobApiError).status).toBe(400);
      }
      const big = await fetchKeySetOnce(`${base}/big`, false).catch((e) => e);
      expect(big).toBeInstanceOf(Error);
    } finally {
      server.stop(true);
    }
  });
});

describe("parseApiClientRequest", () => {
  const good = () => ({
    name: "  Zz district reader ",
    contact: "",
    jwks: { keys: [ecPublic("k1")] },
    resourceTypes: ["Group", "Patient", "Condition", "Patient"],
    bulkAllowed: false,
    patientScope: "missions",
    missionIds: [M1.toUpperCase(), M1],
  });

  const details = (body: unknown, forUpdate = false): string[] => {
    try {
      parseApiClientRequest(body, { forUpdate, nodeEnv: "production" });
    } catch (e) {
      expect(e).toBeInstanceOf(JobApiError);
      expect((e as JobApiError).status).toBe(400);
      return (e as JobApiError).details?.length ? (e as JobApiError).details! : [(e as JobApiError).message];
    }
    return [];
  };

  test("trims, dedupes, orders types as the API lists them, lower-cases missions", () => {
    const p = parseApiClientRequest(good(), { nodeEnv: "production" });
    expect(p.name).toBe("Zz district reader");
    expect(p.contact).toBeNull();
    expect(p.resourceTypes).toEqual(["Patient", "Condition", "Group"]);
    expect(p.missionIds).toEqual([M1]);
    expect(p.key?.kind).toBe("jwks");
    expect(p.bulkAllowed).toBe(false);
  });

  test("All patients needs the confirm (Q131); missions need at least one", () => {
    expect(details({ ...good(), patientScope: "all", missionIds: [] })).toEqual([
      "Confirm that this system may read every patient on this server.",
    ]);
    const all = parseApiClientRequest({ ...good(), patientScope: "all", confirmAllPatients: true }, { nodeEnv: "production" });
    expect(all.patientScope).toBe("all");
    expect(all.missionIds).toEqual([]);
    expect(details({ ...good(), missionIds: [] })).toEqual(["Choose at least one mission."]);
    expect(details({ ...good(), missionIds: ["nope"] })).toEqual(["Unknown mission."]);
  });

  test("key: one source exactly on create; none on update keeps the key", () => {
    expect(details({ ...good(), jwks: undefined })).toEqual([KEY_MESSAGES.noSource]);
    expect(details({ ...good(), jwksUrl: "https://reader.example.org/jwks" })).toEqual([KEY_MESSAGES.oneSource]);
    expect(parseApiClientRequest({ ...good(), jwks: null }, { forUpdate: true }).key).toBeUndefined();
    const url = parseApiClientRequest({ ...good(), jwks: null, jwksUrl: "https://10.0.0.9/jwks", allowPrivateAddress: true }, { nodeEnv: "production" });
    expect(url.key).toEqual({ kind: "url", url: "https://10.0.0.9/jwks", allowPrivateAddress: true });
    expect(details({ ...good(), jwks: null, jwksUrl: "https://10.0.0.9/jwks" })[0]).toContain("private network");
  });

  test("types: unknown or none refused; name required; several problems listed together", () => {
    expect(details({ ...good(), resourceTypes: ["Patient", "Claim"] })).toEqual(["Unknown record type."]);
    expect(details({ ...good(), resourceTypes: [] })).toEqual(["Choose at least one record type."]);
    const many = details({ ...good(), name: " ", resourceTypes: [], bulkAllowed: "yes" });
    expect(many.length).toBe(3);
    expect(details(null)).toEqual(["Send JSON (ApiClientRequest)"]);
  });
});

describe("toApiClientView", () => {
  test("shows kids and hints, the URLs to give, no key members", () => {
    const key = ecPublic("view-kid");
    const row = {
      id: "00000000-0000-4000-8000-0000000000c1",
      name: "Zz reader",
      contact: null,
      jwks: { keys: [key] },
      jwksUrl: null,
      allowPrivateAddress: false,
      resourceTypes: ["Group", "Patient"],
      bulkAllowed: true,
      patientScope: "missions",
      missionIds: [M1],
      rateTokens: 60,
      rateAt: null,
      createdById: null,
      createdAt: new Date("2026-12-14T10:00:00Z"),
      updatedAt: new Date("2026-12-14T10:00:00Z"),
      revokedAt: null,
      revokedById: null,
      lastUsedAt: null,
      lastTokenAt: null,
    } as FhirApiClientRow;
    const v = toApiClientView(row, { requests: 7, refused: 2 }, "https://fl.example.org/");
    expect(v.keyIds).toEqual(["view-kid"]);
    expect(v.keySource).toBe("jwks");
    expect(v.resourceTypes).toEqual(["Patient", "Group"]);
    expect(v.fhirBaseUrl).toBe("https://fl.example.org/api/fhir");
    expect(v.tokenUrl).toBe("https://fl.example.org/api/fhir/auth/token");
    expect(v.requests24h).toBe(7);
    expect(v.refused24h).toBe(2);
    expect(JSON.stringify(v)).not.toContain(String(key.x));
    expect(apiUrls("https://a.example.org").tokenUrl).toBe("https://a.example.org/api/fhir/auth/token");
  });
});
