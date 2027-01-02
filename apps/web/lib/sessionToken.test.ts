import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import jwt from "jsonwebtoken";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";
import {
  LEGACY_SESSION_TOKENS_ACCEPTED_UNTIL,
  SESSION_TOKEN_PURPOSE,
  readSessionToken,
  sessionTokenIsTooOld,
  signSessionToken,
  tokenVersionIsCurrent,
} from "./sessionToken";
import { forceServerDataShapeForTests } from "./dataShape";
import { NOT_A_DATA_SHAPE } from "./testing/dataShapeValues";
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

// These tests were written while the code's own data shape number was 1, and show the check
// with a server at 1 and at 2. The cutover raised the code's number to 2, so every test here
// starts with a server at 1 stood in; the tests of a server at 2 stand that in themselves.
beforeEach(async () => (await import("./dataShape")).forceServerDataShapeForTests(1));
afterEach(async () => (await import("./dataShape")).forceServerDataShapeForTests(null));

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

describe("the data shape number in a session token", () => {
  afterEach(() => forceServerDataShapeForTests(null));

  const now = new Date();
  /** A session token as the server signs it, with whatever stands where the number goes. */
  const withNumber = (ds: unknown) =>
    signAt({ id: "u-1", email: user.email, purpose: SESSION_TOKEN_PURPOSE, tv: 3, ...(ds === undefined ? {} : { ds }) }, now);
  /** As tokens were signed before they carried a number: the claims of the release before. */
  const fromBefore = () => signAt({ id: "u-1", email: user.email, purpose: SESSION_TOKEN_PURPOSE, tv: 3 }, now);

  test("a new token carries the server's number, whatever that is when it is signed", () => {
    const payload = (token: string) => jwt.decode(token) as Record<string, unknown>;
    expect(payload(signSessionToken(user, 3, secret)).ds).toBe(1);
    forceServerDataShapeForTests(2);
    expect(payload(signSessionToken(user, 3, secret)).ds).toBe(2);
    // Nothing a caller passes in can set it: the function takes the account, the token
    // version and the secret, and reads the number itself.
    expect(signSessionToken.length).toBeLessThanOrEqual(3);
  });

  test("while the server's number is 1 every token is read as before: none, 1, 2, and what is not a number", () => {
    expect(readSessionToken(fromBefore(), { secret, now })).toEqual({
      id: "u-1",
      email: user.email,
      firstName: undefined,
      lastName: undefined,
      tokenVersion: 3,
      legacy: false,
      dataShape: 1,
    });
    expect(readSessionToken(withNumber(1), { secret, now })?.dataShape).toBe(1);
    expect(readSessionToken(withNumber(2), { secret, now })?.dataShape).toBe(2);
    for (const junk of NOT_A_DATA_SHAPE) {
      const claims = readSessionToken(withNumber(junk), { secret, now });
      expect(claims?.id).toBe("u-1");
      expect(claims?.tokenVersion).toBe(3);
      expect(claims?.dataShape).toBe(1);
      expect(sessionTokenIsTooOld(withNumber(junk), { secret, now })).toBe(false);
    }
    expect(sessionTokenIsTooOld(fromBefore(), { secret, now })).toBe(false);
  });

  test("a token without a purpose, from before tokens named one, still counts as 1 and works until its own cutoff", () => {
    const old = signAt({ id: "u-1", email: user.email, isAdmin: true }, before);
    expect(readSessionToken(old, { secret, now: before })).toMatchObject({ legacy: true, dataShape: 1 });
  });

  test("with the server at 2: a token without a number, with 1 or with something that is not a number is refused; 2 and 3 pass", () => {
    forceServerDataShapeForTests(2);
    for (const token of [fromBefore(), withNumber(1), ...NOT_A_DATA_SHAPE.map(withNumber)]) {
      expect(readSessionToken(token, { secret, now })).toBeNull();
      expect(sessionTokenIsTooOld(token, { secret, now })).toBe(true);
    }
    for (const n of [2, 3]) {
      expect(readSessionToken(withNumber(n), { secret, now })).toMatchObject({ id: "u-1", tokenVersion: 3, dataShape: n });
      expect(sessionTokenIsTooOld(withNumber(n), { secret, now })).toBe(false);
    }
    // A token this server signs now passes.
    expect(readSessionToken(signSessionToken(user, 3, secret), { secret })?.dataShape).toBe(2);
  });

  test("a token signed while the server was at 1 is refused once the server is at 2", () => {
    const token = signSessionToken(user, 3, secret);
    expect(readSessionToken(token, { secret })?.id).toBe("u-1");
    forceServerDataShapeForTests(2);
    expect(readSessionToken(token, { secret })).toBeNull();
    expect(sessionTokenIsTooOld(token, { secret })).toBe(true);
  });

  test("the number cannot be changed on a token: a payload edited after signing is refused outright", () => {
    forceServerDataShapeForTests(2);
    const [head, body, signature] = withNumber(1).split(".");
    const edited = { ...(JSON.parse(Buffer.from(body, "base64url").toString()) as object), ds: 2 };
    const forged = [head, Buffer.from(JSON.stringify(edited)).toString("base64url"), signature].join(".");
    expect(readSessionToken(forged, { secret, now })).toBeNull();
    // Not "too old" either: it is not a session token at all.
    expect(sessionTokenIsTooOld(forged, { secret, now })).toBe(false);
  });

  test("'too old' is said only of a token that is a session token in every other way", () => {
    forceServerDataShapeForTests(2);
    expect(sessionTokenIsTooOld("", { secret, now })).toBe(false);
    expect(sessionTokenIsTooOld("not-a-token", { secret, now })).toBe(false);
    // Another secret, another purpose, another algorithm, expired, no id.
    expect(sessionTokenIsTooOld(withNumber(1), { secret: `${secret}-other`, now })).toBe(false);
    expect(sessionTokenIsTooOld(signAt({ id: "u-1", purpose: "2fa_login", ds: 1 }, now), { secret, now })).toBe(false);
    expect(
      sessionTokenIsTooOld(signAt({ id: "u-1", purpose: SESSION_TOKEN_PURPOSE, ds: 1 }, now, { algorithm: "HS512" }), { secret, now }),
    ).toBe(false);
    const expired = signAt({ id: "u-1", purpose: SESSION_TOKEN_PURPOSE }, new Date(now.getTime() - 40 * 24 * 3600 * 1000));
    expect(sessionTokenIsTooOld(expired, { secret, now })).toBe(false);
    expect(sessionTokenIsTooOld(signAt({ purpose: SESSION_TOKEN_PURPOSE, ds: 1 }, now), { secret, now })).toBe(false);
  });

  test("lifetime, algorithm and the other claims are as they were", () => {
    const payload = jwt.decode(signSessionToken(user, 3, secret), { complete: true })!;
    const claims = payload.payload as Record<string, number | string>;
    expect(payload.header).toEqual({ alg: "HS256", typ: "JWT" });
    expect(Number(claims.exp) - Number(claims.iat)).toBe(30 * 24 * 3600);
    expect(Object.keys(claims)).toEqual([
      "id", "email", "accountType", "isAdmin", "doctorSpecialty", "purpose", "tv", "ds", "iat", "exp",
    ]);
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
