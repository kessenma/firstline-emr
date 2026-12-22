import { describe, expect, test } from "bun:test";
import jwt from "jsonwebtoken";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";
import {
  LEGACY_SESSION_TOKENS_ACCEPTED_UNTIL,
  SESSION_TOKEN_PURPOSE,
  readSessionToken,
  signSessionToken,
  tokenVersionIsCurrent,
} from "./sessionToken";
import { CLINICIAN } from "@firstline/shared/user";

const secret = "test-secret-for-session-tokens-0123456789";
const before = new Date(LEGACY_SESSION_TOKENS_ACCEPTED_UNTIL.getTime() - 24 * 3600 * 1000);
const after = new Date(LEGACY_SESSION_TOKENS_ACCEPTED_UNTIL.getTime() + 1000);
const user = { id: "u-1", email: "hiba@example.test", accountType: CLINICIAN, isAdmin: true };

function signAt(claims: Record<string, unknown>, at: Date, opts: jwt.SignOptions = {}) {
  return jwt.sign({ iat: Math.floor(at.getTime() / 1000), ...claims }, secret, {
    expiresIn: "30d",
    ...opts,
  });
}

describe("session tokens", () => {
  test("new tokens name their purpose and carry the token version", () => {
    const token = signSessionToken(user, 3, secret);
    const raw = jwt.decode(token, { complete: true })!;
    expect(raw.header.alg).toBe("HS256");
    expect((raw.payload as Record<string, unknown>).purpose).toBe(SESSION_TOKEN_PURPOSE);
    expect((raw.payload as Record<string, unknown>).tv).toBe(3);

    const claims = readSessionToken(token, { secret });
    expect(claims?.id).toBe("u-1");
    expect(claims?.tokenVersion).toBe(3);
    expect(claims?.legacy).toBe(false);
  });

  test("tokens without a purpose are accepted until the cutoff, then refused", () => {
    const old = signAt({ id: "u-1", email: user.email, isAdmin: true }, before);
    const early = readSessionToken(old, { secret, now: before });
    expect(early?.legacy).toBe(true);
    expect(early?.tokenVersion).toBe(0);

    const late = signAt({ id: "u-1", email: user.email }, new Date(after.getTime() - 60_000));
    expect(readSessionToken(late, { secret, now: after })).toBeNull();
  });

  test("tokens made for something else are refused", () => {
    const now = new Date();
    for (const purpose of ["2fa_login", "totp_setup", "powersync"]) {
      expect(readSessionToken(signAt({ id: "u-1", purpose }, now), { secret, now })).toBeNull();
    }
    // PowerSync connection token: no `id`.
    const ps = signAt({ sub: "u-1", user_id: "u-1", aud: ["powersync"] }, now);
    expect(readSessionToken(ps, { secret, now })).toBeNull();
    // Second-step token: `userId`, not `id`.
    const step = signAt({ userId: "u-1", authMethod: "passkey" }, now);
    expect(readSessionToken(step, { secret, now })).toBeNull();
  });

  test("another algorithm or no signature is refused", () => {
    const now = new Date();
    const claims = { id: "u-1", email: user.email, purpose: SESSION_TOKEN_PURPOSE, tv: 0 };
    for (const algorithm of ["HS384", "HS512"] as const) {
      expect(readSessionToken(signAt(claims, now, { algorithm }), { secret, now })).toBeNull();
    }
    const unsigned = jwt.sign(claims, "", { algorithm: "none" });
    expect(readSessionToken(unsigned, { secret, now })).toBeNull();
    const wrongSecret = jwt.sign(claims, "another-secret-0123456789", { expiresIn: "1h" });
    expect(readSessionToken(wrongSecret, { secret, now })).toBeNull();
  });

  test("expired tokens are refused", () => {
    const token = signSessionToken(user, 0, secret);
    const in31Days = new Date(Date.now() + 31 * 24 * 3600 * 1000);
    expect(readSessionToken(token, { secret, now: in31Days })).toBeNull();
  });

  test("a raised token version ends older tokens", () => {
    const claims = readSessionToken(signSessionToken(user, 0, secret), { secret })!;
    expect(tokenVersionIsCurrent(claims, 0)).toBe(true);
    expect(tokenVersionIsCurrent(claims, null)).toBe(true);
    expect(tokenVersionIsCurrent(claims, 1)).toBe(false);
  });
});

describe("where session tokens are made", () => {
  // Every 30-day session token is signed by signSessionToken, so none is issued
  // without a purpose or token version.
  test("no other file signs a token with the session lifetime", () => {
    const webRoot = join(import.meta.dir, "..");
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === "node_modules" || name.startsWith(".")) continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts")) {
          if (readFileSync(path, "utf8").includes("AUTH_TOKEN_EXPIRY")) {
            hits.push(relative(webRoot, path));
          }
        }
      }
    };
    for (const dir of ["app", "lib", "utils", "components"]) walk(join(webRoot, dir));
    expect(hits.sort()).toEqual(["lib/jwt-config.ts", "lib/sessionToken.ts"]);
  });
});
