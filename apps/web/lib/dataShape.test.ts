// The data shape number (docs/features/specialties-and-demo-entry, "Old apps: a clean break"):
// what an app may state at sign-in, when it is too old, that the server's number is 1 and that
// nothing but a test can stand in another, and where a phone's session token is read.
import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { APP_TOO_OLD_CODE, APP_TOO_OLD_MESSAGE, DATA_SHAPE } from "@firstline/shared/user";
import {
  APP_TOO_OLD_BODY,
  APP_TOO_OLD_STATUS,
  appIsTooOld,
  forceServerDataShapeForTests,
  serverDataShape,
  statedDataShape,
} from "./dataShape";
import { NOT_A_DATA_SHAPE } from "./testing/dataShapeValues";

const WEB = join(import.meta.dir, "..");
const ROOT = join(WEB, "..", "..");

/** Those, and what only code can hand over. */
const NOT_A_NUMBER: unknown[] = [...NOT_A_DATA_SHAPE, undefined, Number.POSITIVE_INFINITY, Number.NaN];

afterEach(() => forceServerDataShapeForTests(null));

describe("the server's data shape number", () => {
  test("is 2 since the cutover: every build of shape 1 is refused", () => {
    expect(DATA_SHAPE).toBe(2);
    expect(serverDataShape()).toBe(2);
    for (const sent of [...NOT_A_NUMBER, 1]) expect(appIsTooOld(sent)).toBe(true);
    expect(appIsTooOld(2)).toBe(false);
  });

  test("a test can stand in another number, and take it away again", () => {
    forceServerDataShapeForTests(3);
    expect(serverDataShape()).toBe(3);
    forceServerDataShapeForTests(null);
    expect(serverDataShape()).toBe(DATA_SHAPE);
  });

  test("that stand-in refuses to run in a production process", () => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      expect(() => forceServerDataShapeForTests(2)).toThrow("tests only");
      expect(() => forceServerDataShapeForTests(null)).toThrow("tests only");
      expect(serverDataShape()).toBe(DATA_SHAPE);
    } finally {
      if (before === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = before;
    }
  });
});

describe("what an app states at sign-in", () => {
  test("a whole number of 1 or more is taken as it is", () => {
    for (const n of [1, 2, 3, 40, Number.MAX_SAFE_INTEGER]) expect(statedDataShape(n)).toBe(n);
  });

  test("anything else counts as no number, which is 1", () => {
    for (const junk of NOT_A_NUMBER) expect(statedDataShape(junk)).toBe(1);
  });

  test("while the server's number is 1 no app is too old, whatever it sends", () => {
    forceServerDataShapeForTests(1);
    for (const sent of [...NOT_A_NUMBER, 1, 2, 3, Number.MAX_SAFE_INTEGER]) {
      expect(appIsTooOld(sent)).toBe(false);
    }
  });

  test("with the server at 2: no number, 1 and everything that is not a number are too old; 2 and more are not", () => {
    forceServerDataShapeForTests(2);
    for (const sent of [...NOT_A_NUMBER, 1]) expect(appIsTooOld(sent)).toBe(true);
    for (const sent of [2, 3, Number.MAX_SAFE_INTEGER]) expect(appIsTooOld(sent)).toBe(false);
  });

  test("the answer an app that is too old gets", () => {
    expect(APP_TOO_OLD_STATUS).toBe(426);
    expect(APP_TOO_OLD_BODY).toEqual({
      error: "This app is too old for this server. Update the app.",
      code: "APP_TOO_OLD",
    });
    expect(APP_TOO_OLD_BODY.error).toBe(APP_TOO_OLD_MESSAGE);
    expect(APP_TOO_OLD_BODY.code).toBe(APP_TOO_OLD_CODE);
  });
});

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name === "public") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

describe("nothing else can change the server's number", () => {
  const files = sourceFiles(WEB).map((full) => ({ file: relative(WEB, full), text: readFileSync(full, "utf8") }));

  test("no source file but the one that defines it names the stand-in for tests", () => {
    const naming = files.filter((f) => f.text.includes("forceServerDataShapeForTests")).map((f) => f.file);
    expect(naming).toEqual(["lib/dataShape.ts"]);
  });

  test("the number is a constant: no environment variable, setting or request is read for it", () => {
    const shared = readFileSync(join(ROOT, "packages/shared/src/user/dataShape.ts"), "utf8");
    expect(shared).toMatch(/^export const DATA_SHAPE = 2;$/m);
    expect(shared).not.toContain("process.env");
    const own = files.find((f) => f.file === "lib/dataShape.ts")!.text;
    // The one environment read is the refusal to stand in a number in production.
    expect(own.match(/process\.env\.\w+/g)).toEqual(["process.env.NODE_ENV"]);
    expect(own).toContain("return forcedForTests ?? DATA_SHAPE;");
    expect(own.match(/forcedForTests = /g)?.length).toBe(1);
    // Nobody else assigns the constant's name or reads a number for the server from the environment.
    for (const f of files) {
      expect(`${f.file}: ${/process\.env\.\w*DATA_SHAPE/i.test(f.text)}`).toBe(`${f.file}: false`);
    }
  });
});

describe("where a phone's session token is read", () => {
  const files = sourceFiles(WEB).map((full) => ({ file: relative(WEB, full), text: readFileSync(full, "utf8") }));
  const calling = (pattern: RegExp) => files.filter((f) => pattern.test(f.text)).map((f) => f.file).sort();

  test("readSessionToken has two callers: every route's session check, and the check by token alone", () => {
    expect(calling(/\breadSessionToken\(/)).toEqual(["lib/dal.ts", "lib/sessionToken.ts", "lib/sessionTokenAccount.ts"]);
    // The reading without the data shape check stays inside the file, and "too old" is asked
    // only to say why a session ended.
    expect(calling(/\bverifySessionToken\(/)).toEqual(["lib/sessionToken.ts"]);
    expect(calling(/\bsessionTokenIsTooOld\(/)).toEqual(["lib/dal.ts", "lib/sessionToken.ts"]);
    const own = files.find((f) => f.file === "lib/sessionToken.ts")!.text;
    expect(own).toContain("\nfunction verifySessionToken(");
    expect(own).not.toContain("export function verifySessionToken(");
  });

  /**
   * Every source file that checks or opens a signed token of any kind, and what it reads. A
   * phone's session token can only be accepted by a file that does this, so a new file fails
   * here until someone has looked at it. Only lib/sessionToken.ts reads session tokens.
   */
  const TOKEN_READERS: Record<string, string> = {
    "lib/sessionToken.ts": "session tokens: the one place, with the data shape check",
    "lib/secondStepToken.ts": "the 5-minute proof of a finished second step (no `id`, so never a session)",
    "lib/secondStepSetup.ts": "the token of an authenticator being set up",
    "lib/passwordResetProof.ts": "the proof a password reset step hands to the next",
    "lib/confirmations/loginToken.ts": "the sign-in step token while a Telegram approval is waited for",
    "lib/rx-access-gate.ts": "a patient's pass to a prescription page",
    "lib/server/videoCall.ts": "a call's capture token",
    "lib/fhir/api/auth/assertion.ts": "an API client's signed assertion",
    "lib/webSessionCookie.ts": "the browser's own session cookie",
    "proxy.ts": "the browser's own session cookie",
    "app/api/auth/2fa/recovery/route.ts": "the sign-in step token (purpose 2fa_login)",
    "app/api/auth/mobile-login/verify-2fa/route.ts": "the sign-in step token (purpose 2fa_login)",
    "app/api/auth/totp/verify/route.ts": "the sign-in step token (purpose 2fa_login)",
    "app/api/auth/webauthn/authenticate/verify/route.ts": "the passkey challenge token",
    "app/api/auth/webauthn/verify-test/route.ts": "the passkey challenge token",
  };

  test("every file that verifies or decodes a signed token is on the list above", () => {
    const readers = files
      .filter((f) => /from ["'](jsonwebtoken|jose|next-auth\/jwt)["']/.test(f.text))
      .filter((f) => /\bjwt\.(verify|decode)\(|\b(jwtVerify|decodeJwt|getToken|decode)\(/.test(f.text))
      .map((f) => f.file)
      .sort();
    expect(readers).toEqual(Object.keys(TOKEN_READERS).sort());
    for (const why of Object.values(TOKEN_READERS)) expect(why.length).toBeGreaterThan(15);
  });
});
