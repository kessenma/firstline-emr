// lib/anesthesia/drugReportProof.test.ts
// The proof a browser holds after the check of one link for local staff (phase DR5): it is for
// that link's report, short-lived, and nothing else passes as one. No secret is written here:
// the test's secret and every token are made while it runs.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import jwt from "jsonwebtoken";
import { readSessionToken, signSessionToken } from "@/lib/sessionToken";
import { DRUG_REPORT_PROOF_GATE, DRUG_REPORT_PROOF_SECONDS, makeReportProof, readReportProof } from "./drugReportProof";

describe("the proof of one link's check", () => {
  const before = { jwt: process.env.JWT_SECRET, nextAuth: process.env.NEXTAUTH_SECRET };
  const secret = `made-up-${randomUUID()}`;
  const report = randomUUID();

  beforeAll(() => {
    process.env.JWT_SECRET = secret;
  });
  afterAll(() => {
    if (before.jwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = before.jwt;
  });

  test("names the gate and the one report, and runs out after half an hour", () => {
    const proof = makeReportProof(report);
    expect(readReportProof(proof)).toBe(report);
    const claims = jwt.decode(proof) as { gate: string; rid: string; iat: number; exp: number };
    expect(claims.gate).toBe(DRUG_REPORT_PROOF_GATE);
    expect(claims.rid).toBe(report);
    expect(claims.exp - claims.iat).toBe(30 * 60);
    expect(DRUG_REPORT_PROOF_SECONDS).toBe(30 * 60);
    // Nothing else rides in it: no account, no mission, no link id, no code.
    expect(Object.keys(claims).sort()).toEqual(["exp", "gate", "iat", "rid"]);
  });

  test("a proof that ran out is none", () => {
    const old = jwt.sign({ gate: DRUG_REPORT_PROOF_GATE, rid: report }, secret, { algorithm: "HS256", expiresIn: -5 });
    expect(readReportProof(old)).toBeNull();
  });

  test("a token made for anything else is none: a prescription's proof, a session, another gate", () => {
    // What the prescription pages hand a browser (lib/rx-access-gate.ts): a gate and an order.
    for (const gate of ["patient", "pharmacy"]) {
      expect(readReportProof(jwt.sign({ gate, uuid: report }, secret, { algorithm: "HS256", expiresIn: 60 }))).toBeNull();
      expect(readReportProof(jwt.sign({ gate, uuid: report, rid: report }, secret, { algorithm: "HS256", expiresIn: 60 }))).toBeNull();
    }
    expect(readReportProof(jwt.sign({ rid: report }, secret, { algorithm: "HS256", expiresIn: 60 }))).toBeNull();
    expect(readReportProof(jwt.sign({ gate: DRUG_REPORT_PROOF_GATE }, secret, { algorithm: "HS256", expiresIn: 60 }))).toBeNull();
    expect(readReportProof(jwt.sign({ gate: DRUG_REPORT_PROOF_GATE, rid: 7 }, secret, { algorithm: "HS256", expiresIn: 60 }))).toBeNull();
    const session = signSessionToken({ id: randomUUID(), email: "made-up@example.test" }, 1);
    expect(readReportProof(session)).toBeNull();
    for (const nothing of [null, undefined, "", "not-a-token"]) expect(readReportProof(nothing)).toBeNull();
  });

  test("a proof is no session: the reader of signed-in requests refuses it", () => {
    expect(readSessionToken(makeReportProof(report))).toBeNull();
    // And the prescription pages' check reads a gate of theirs and an order: this proof has neither.
    const claims = jwt.decode(makeReportProof(report)) as Record<string, unknown>;
    expect(["patient", "pharmacy"]).not.toContain(claims.gate);
    expect(claims.uuid).toBeUndefined();
  });

  test("the check names the one algorithm, as every check of a token this server signed does", () => {
    const source = readFileSync(join(import.meta.dir, "drugReportProof.ts"), "utf8");
    const checks = source.match(/jwt\.verify\([^;]*;/g) ?? [];
    expect(checks.length).toBe(1);
    for (const check of checks) expect(check).toContain("SERVER_TOKEN_CHECK)");
    expect(source).toContain("algorithm: SERVER_TOKEN_ALGORITHM");
  });

  test("only this server's own signature, with its one algorithm, passes", () => {
    const claims = { gate: DRUG_REPORT_PROOF_GATE, rid: report };
    expect(readReportProof(jwt.sign(claims, `another-${randomUUID()}`, { algorithm: "HS256", expiresIn: 60 }))).toBeNull();
    expect(readReportProof(jwt.sign(claims, secret, { algorithm: "HS512", expiresIn: 60 }))).toBeNull();
    const unsigned = `${Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ ...claims, exp: Math.floor(Date.now() / 1000) + 60 })).toString("base64url")}.`;
    expect(readReportProof(unsigned)).toBeNull();
    // One report's proof with another report written into it no longer carries a signature that fits.
    const [head, , signature] = makeReportProof(report).split(".");
    const forged = `${head}.${Buffer.from(JSON.stringify({ ...claims, rid: randomUUID(), exp: Math.floor(Date.now() / 1000) + 60 })).toString("base64url")}.${signature}`;
    expect(readReportProof(forged)).toBeNull();
  });
});
