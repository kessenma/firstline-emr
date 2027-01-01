// lib/signedTokens.ts: a token signed by this server is checked with the
// algorithm named. Tokens are made here with jsonwebtoken itself, in each
// algorithm and with the same secret, so the only thing that differs is the
// algorithm.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import jwt from "jsonwebtoken";
import { SERVER_TOKEN_ALGORITHM, SERVER_TOKEN_CHECK } from "./signedTokens";

const verifyServerToken = (token: string, secret: string) => jwt.verify(token, secret, SERVER_TOKEN_CHECK);

const SECRET = "a-test-secret-of-some-length";

describe("a check made with SERVER_TOKEN_CHECK", () => {
  test("a token signed with HS256 and the secret is read", () => {
    const token = jwt.sign({ purpose: "x", n: 1 }, SECRET, { algorithm: "HS256", expiresIn: 60 });
    expect(verifyServerToken(token, SECRET)).toMatchObject({ purpose: "x", n: 1 });
    expect(SERVER_TOKEN_ALGORITHM).toBe("HS256");
    expect(SERVER_TOKEN_CHECK).toEqual({ algorithms: ["HS256"] });
  });

  test("a token signed without naming an algorithm is HS256, so tokens already handed out are still read", () => {
    const token = jwt.sign({ n: 2 }, SECRET, { expiresIn: 60 });
    expect(JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString()).alg).toBe("HS256");
    expect(verifyServerToken(token, SECRET)).toMatchObject({ n: 2 });
  });

  test("the same secret with another HMAC size is refused", () => {
    for (const algorithm of ["HS384", "HS512"] as const) {
      const token = jwt.sign({ n: 3 }, SECRET, { algorithm, expiresIn: 60 });
      expect(() => verifyServerToken(token, SECRET)).toThrow("invalid algorithm");
    }
  });

  test("an unsigned token is refused", () => {
    const token = jwt.sign({ n: 4 }, "", { algorithm: "none" });
    expect(() => verifyServerToken(token, SECRET)).toThrow();
  });

  test("a wrong secret and an expired token are refused", () => {
    const wrong = jwt.sign({ n: 5 }, "another-secret", { algorithm: "HS256", expiresIn: 60 });
    expect(() => verifyServerToken(wrong, SECRET)).toThrow("invalid signature");
    const old = jwt.sign({ n: 6, exp: Math.floor(Date.now() / 1000) - 10 }, SECRET, { algorithm: "HS256" });
    expect(() => verifyServerToken(old, SECRET)).toThrow("jwt expired");
  });
});

describe("the photo capture token", () => {
  const claims = { typ: "consult-photo-capture", sid: "s-1", pid: "p-1", uid: "u-1" };

  test("made by the server: read; the same claims in another algorithm: not read", async () => {
    const saved = process.env.JWT_SECRET;
    process.env.JWT_SECRET = SECRET;
    try {
      const { mintCaptureToken, verifyCaptureToken } = await import("./server/videoCall");
      const made = mintCaptureToken({ sessionId: "s-1", patientId: "p-1", userId: "u-1" });
      expect(verifyCaptureToken(made)).toMatchObject(claims);
      expect(verifyCaptureToken(jwt.sign(claims, SECRET, { algorithm: "HS256", expiresIn: 60 }))).toMatchObject(claims);
      expect(verifyCaptureToken(jwt.sign(claims, SECRET, { algorithm: "HS384", expiresIn: 60 }))).toBeNull();
      expect(verifyCaptureToken(jwt.sign(claims, SECRET, { algorithm: "HS512", expiresIn: 60 }))).toBeNull();
    } finally {
      // Assigning undefined would leave the string "undefined" behind for later files.
      if (saved === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = saved;
    }
  });
});

describe("who checks tokens this way", () => {
  test("the prescription gate, the photo capture token and the passkey check pass SERVER_TOKEN_CHECK to every check", () => {
    const webRoot = join(import.meta.dir, "..");
    for (const f of [
      "lib/rx-access-gate.ts",
      "lib/server/videoCall.ts",
      "app/api/auth/webauthn/verify-test/route.ts",
    ]) {
      const source = readFileSync(join(webRoot, f), "utf8");
      const checks = source.match(/jwt\.verify\([^;]*;/g) ?? [];
      expect(checks.length).toBeGreaterThan(0);
      for (const check of checks) expect(`${f}: ${check}`).toContain("SERVER_TOKEN_CHECK)");
    }
  });
});
