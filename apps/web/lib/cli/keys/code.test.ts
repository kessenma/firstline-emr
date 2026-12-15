import { describe, expect, test } from "bun:test";
import { PAIR_CODE, normalizePairCode } from "@firstline/shared/cli";
import {
  cliBearer,
  cliVersionFrom,
  expiryWarning,
  formatPairCode,
  hashAccessToken,
  hashPairSecret,
  jwkThumbprint,
  keyState,
  missingScopeMessage,
  newAccessToken,
  newPairCode,
  pairSecretMatches,
  randomCodePart,
  toCliKeyView,
} from "./code";

const NOW = new Date("2027-03-01T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const KEY_ID = "0b6e1c2a-0000-4000-8000-0000000000aa";

describe("pairing code (CD3)", () => {
  test("handle 4 + secret 10 from the alphabet; the shown form reads back", () => {
    for (let i = 0; i < 50; i++) {
      const c = newPairCode();
      expect(c.handle).toHaveLength(PAIR_CODE.handleLength);
      expect(c.secret).toHaveLength(PAIR_CODE.secretLength);
      for (const ch of c.handle + c.secret) expect(PAIR_CODE.alphabet.includes(ch)).toBe(true);
      expect(normalizePairCode(c.display)).toEqual({ handle: c.handle, secret: c.secret });
      expect(normalizePairCode(c.display.toLowerCase().replace(/-/g, " "))).toEqual({ handle: c.handle, secret: c.secret });
    }
    expect(formatPairCode("K7QM", "2XRD5PAHN4")).toBe("K7QM-2XRD5-PAHN4");
  });

  test("every byte maps into the alphabet without bias (32 divides 256)", () => {
    const bytes = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
    const s = randomCodePart(256, () => bytes);
    const counts = new Map<string, number>();
    for (const ch of s) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    expect(counts.size).toBe(32);
    expect([...counts.values()].every((n) => n === 8)).toBe(true);
  });

  test("the secret is stored as a hash bound to its key; compared in constant time", () => {
    const h = hashPairSecret(KEY_ID, "2XRD5PAHN4");
    expect(h).toMatch(/^[0-9a-f]+$/);
    expect(h).not.toContain("2XRD5PAHN4");
    expect(pairSecretMatches(KEY_ID, "2XRD5PAHN4", h)).toBe(true);
    expect(pairSecretMatches(KEY_ID, "2XRD5PAHN5", h)).toBe(false);
    expect(pairSecretMatches(KEY_ID.replace("aa", "ab"), "2XRD5PAHN4", h)).toBe(false);
    expect(pairSecretMatches(KEY_ID, "2XRD5PAHN4", null)).toBe(false);
  });
});

describe("access tokens (CD4)", () => {
  test("flc_ prefix, only the hash is stored, and only flc_ bearers are read", () => {
    const t = newAccessToken();
    expect(t.startsWith("flc_")).toBe(true);
    expect(t.length).toBeGreaterThan(40);
    expect(hashAccessToken(t)).not.toContain(t.slice(4));
    expect(cliBearer(`Bearer ${t}`)).toBe(t);
    expect(cliBearer("Bearer eyJ.mobile.token")).toBeNull();
    expect(cliBearer(null)).toBeNull();
    expect(cliBearer(`Bearer flc_${"x".repeat(300)}`)).toBeNull();
  });
});

describe("key state and view", () => {
  const base = {
    revokedAt: null as Date | null,
    publicJwk: null as unknown,
    pairHandle: "K7QM" as string | null,
    pairExpiresAt: new Date(NOW.getTime() + 5 * 60_000) as Date | null,
    pairFailures: 0,
    expiresAt: new Date(NOW.getTime() + 90 * DAY),
  };
  test("waiting, code expired (time, failures, cleared), active, expired, revoked", () => {
    expect(keyState(base, NOW)).toBe("waiting_for_pairing");
    expect(keyState({ ...base, pairExpiresAt: new Date(NOW.getTime() - 1) }, NOW)).toBe("code_expired");
    expect(keyState({ ...base, pairFailures: 5 }, NOW)).toBe("code_expired");
    expect(keyState({ ...base, pairHandle: null }, NOW)).toBe("code_expired");
    expect(keyState({ ...base, publicJwk: { kty: "EC" }, pairHandle: null }, NOW)).toBe("active");
    expect(keyState({ ...base, publicJwk: { kty: "EC" }, expiresAt: NOW }, NOW)).toBe("expired");
    expect(keyState({ ...base, publicJwk: { kty: "EC" }, revokedAt: NOW }, NOW)).toBe("revoked");
  });
  test("the view carries the last address and CLI version, never the code", () => {
    const v = toCliKeyView(
      {
        ...base,
        id: KEY_ID,
        name: "backup host",
        userId: "u1",
        scopes: ["export", "nonsense"],
        createdAt: NOW,
        pairedAt: null,
        fingerprint: null,
        lastUsedAt: NOW,
        lastUsedIp: "203.0.113.7",
        lastCliVersion: "0.1.0",
        expiryNoticeStage: 2,
      },
      { userName: "Amira Test", createdByName: "Amira Test", revokedByName: null },
      NOW,
    );
    expect(v.scopes).toEqual(["export"]);
    expect(v.lastUsedIp).toBe("203.0.113.7");
    expect(v.lastCliVersion).toBe("0.1.0");
    expect(v.expiryNoticeStage).toBe(2);
    expect(v.pairExpiresAt).not.toBeNull();
    expect(JSON.stringify(v)).not.toContain("K7QM");
  });
});

describe("words", () => {
  test("expiry warning inside the last week only (CD15)", () => {
    expect(expiryWarning(new Date(NOW.getTime() + 8 * DAY), NOW)).toBeNull();
    expect(expiryWarning(new Date(NOW.getTime() + 3 * DAY), NOW)).toContain("expires in 3 days");
    expect(expiryWarning(new Date(NOW.getTime() + 2 * 60 * 60 * 1000), NOW)).toContain("within 24 hours");
    expect(expiryWarning(new Date(NOW.getTime() - DAY), NOW)).toContain("expired on");
  });
  test("missing scope names what the key may not do", () => {
    expect(missingScopeMessage("openemr")).toContain("work with OpenEMR");
    expect(missingScopeMessage("any")).toContain("no permissions");
  });
  test("CLI version from the form or the User-Agent, nothing odd", () => {
    expect(cliVersionFrom("0.2.0", null)).toBe("0.2.0");
    expect(cliVersionFrom(null, "firstline/0.3.1 node/22")).toBe("0.3.1");
    expect(cliVersionFrom("<script>", "curl/8")).toBeNull();
    expect(cliVersionFrom("x".repeat(40), null)).toBeNull();
  });
  test("JWK thumbprint is RFC 7638's canonical form", () => {
    const a = jwkThumbprint({ kty: "EC", crv: "P-384", x: "AA", y: "BB" });
    const b = jwkThumbprint({ y: "BB", x: "AA", crv: "P-384", kty: "EC" } as never);
    expect(a).toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});
