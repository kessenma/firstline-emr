import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CA_CERT_ERRORS, caCertificateInfo, caCertificateList, checkCaCertificate, MAX_CA_PEM_CHARS } from "./caCert";
import { createRemoteHttp } from "./http";
import { RemoteError } from "./types";

// The organization's own certificate authority (Q54): what a pasted certificate must be, and that
// it is trusted only by the connection's own client, never process-wide.

const FIX = join(import.meta.dir, "__fixtures__", "ca");
const read = (name: string) => readFileSync(join(FIX, name), "utf8");
const NOW = new Date("2026-12-13T12:00:00Z");
/** A made-up key-shaped block, built at run time so no key-looking text sits in the repo. */
const keyBlock = (label: string) => ["-----BEGIN ", label, "-----\nabc\n-----END ", label, "-----"].join("");

describe("checkCaCertificate", () => {
  test("a CA certificate is accepted, normalised, and described", () => {
    const r = checkCaCertificate(`\n  ${read("ca.crt").replace(/\n/g, "\r\n")}  \n`, NOW);
    if (!r.ok) throw new Error(r.error);
    expect(r.pem.startsWith("-----BEGIN CERTIFICATE-----\n")).toBe(true);
    expect(r.pem.endsWith("-----END CERTIFICATE-----\n")).toBe(true);
    expect(r.certificates).toEqual([
      {
        subject: "Example Org Test Root CA",
        issuer: "Example Org Test Root CA",
        validTo: "2036-12-01T00:00:00.000Z",
        fingerprint256: expect.stringMatching(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/),
        selfSigned: true,
      },
    ]);
    expect(caCertificateInfo(r.pem)).toEqual(r.certificates);
    expect(caCertificateList(r.pem)).toHaveLength(1);
  });

  test("a chain of CAs is accepted; a self-signed server certificate saying CA:TRUE is too", () => {
    const chain = checkCaCertificate(`${read("ca.crt")}\n${read("self-signed-server.crt")}`, NOW);
    expect(chain.ok && chain.certificates.map((c) => c.subject)).toEqual(["Example Org Test Root CA", "localhost"]);
    expect(chain.ok && caCertificateList(chain.pem)).toHaveLength(2);
  });

  test("refusals, each with a plain reason and never the pasted text", () => {
    const cases: Array<[unknown, string]> = [
      ["", CA_CERT_ERRORS.empty],
      [null, CA_CERT_ERRORS.empty],
      [42, CA_CERT_ERRORS.empty],
      ["x".repeat(MAX_CA_PEM_CHARS + 1), CA_CERT_ERRORS.tooLong],
      [keyBlock("PRIVATE KEY"), CA_CERT_ERRORS.privateKey],
      [`${read("ca.crt")}\n${keyBlock("RSA PRIVATE KEY")}`, CA_CERT_ERRORS.privateKey],
      ["just some text", CA_CERT_ERRORS.notPem],
      [`made-up note\n${read("ca.crt")}`, CA_CERT_ERRORS.notPem],
      ["-----BEGIN CERTIFICATE REQUEST-----\nabc\n-----END CERTIFICATE REQUEST-----", CA_CERT_ERRORS.otherBlock("CERTIFICATE REQUEST")],
      [Array(6).fill(read("ca.crt")).join("\n"), CA_CERT_ERRORS.tooMany],
      ["-----BEGIN CERTIFICATE-----\nbm90IGEgY2VydA==\n-----END CERTIFICATE-----", CA_CERT_ERRORS.unreadable(1)],
      [read("leaf.crt"), CA_CERT_ERRORS.notCa(1)],
      [`${read("ca.crt")}${read("leaf.crt")}`, CA_CERT_ERRORS.notCa(2)],
      [read("expired-ca.crt"), CA_CERT_ERRORS.expired(1, "2021-01-01")],
      [read("ca.crt"), CA_CERT_ERRORS.notYetValid(1, "2026-12-01")],
    ];
    for (const [input, error] of cases) {
      const when = error === CA_CERT_ERRORS.notYetValid(1, "2026-12-01") ? new Date("2026-11-01T00:00:00Z") : NOW;
      const r = checkCaCertificate(input, when);
      expect({ input: String(input).slice(0, 40), r }).toEqual({ input: String(input).slice(0, 40), r: { ok: false, error } });
    }
  });

  test("stored values that aren't certificates describe as null", () => {
    expect(caCertificateInfo(null)).toBeNull();
    expect(caCertificateInfo("nothing")).toBeNull();
    expect(caCertificateList(undefined)).toEqual([]);
  });
});

// A local HTTPS server whose certificate comes from a CA made for this test (needs openssl).
const OPENSSL = ["/opt/homebrew/opt/openssl@3/bin/openssl", "openssl"].find(
  (bin) => spawnSync(bin, ["version"], { encoding: "utf8" }).status === 0,
);

describe.skipIf(!OPENSSL)("per-connection trust against a local HTTPS server", () => {
  let dir = "";
  let caPem = "";
  let otherCaPem = "";
  let server: https.Server;
  let base = "";

  const ssl = (...args: string[]) => {
    const r = spawnSync(OPENSSL!, args, { cwd: dir, encoding: "utf8" });
    if (r.status !== 0) throw new Error(`openssl ${args[0]} failed: ${r.stderr}`);
  };

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "fl-ca-test-"));
    writeFileSync(join(dir, "ca.cnf"), "[req]\ndistinguished_name=dn\n[dn]\n[v3_ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n");
    writeFileSync(join(dir, "leaf.ext"), "basicConstraints=CA:FALSE\nsubjectAltName=DNS:localhost,IP:127.0.0.1\n");
    for (const name of ["ca", "other"]) {
      ssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", `${name}.key`, "-out", `${name}.pem`, "-days", "2",
        "-subj", `/CN=Test ${name} CA`, "-config", "ca.cnf", "-extensions", "v3_ca");
    }
    ssl("req", "-newkey", "rsa:2048", "-nodes", "-keyout", "leaf.key", "-out", "leaf.csr", "-subj", "/CN=localhost", "-config", "ca.cnf");
    ssl("x509", "-req", "-in", "leaf.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-out", "leaf.pem", "-days", "2", "-extfile", "leaf.ext");
    caPem = readFileSync(join(dir, "ca.pem"), "utf8");
    otherCaPem = readFileSync(join(dir, "other.pem"), "utf8");
    server = https.createServer(
      { key: readFileSync(join(dir, "leaf.key")), cert: readFileSync(join(dir, "leaf.pem")) },
      (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end('{"resourceType":"CapabilityStatement"}');
      },
    );
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `https://localhost:${(server.address() as AddressInfo).port}/apis/default/fhir`;
  });

  afterAll(() => {
    server?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const client = (caCertificate?: string | null) =>
    createRemoteHttp({ baseUrl: base, nodeEnv: "development", caCertificate, timeoutMs: 5_000 });

  test("without the organization's CA: refused, with the certificate named in the reason", async () => {
    const err = await client().request("GET", "metadata").then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(RemoteError);
    expect((err as RemoteError).kind).toBe("connection");
    expect((err as RemoteError).message).toContain("certificate wasn't accepted");
  });

  test("with it: connects; with another CA: still refused", async () => {
    const ok = await client(caPem).request("GET", "metadata");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ resourceType: "CapabilityStatement" });
    const err = await client(otherCaPem).request("GET", "metadata").then(() => null, (e: unknown) => e);
    expect((err as RemoteError)?.message).toContain("certificate wasn't accepted");
  });

  test("the CA is trusted by that client only, never by the rest of the process", async () => {
    await client(caPem).request("GET", "metadata").then((r) => r.text());
    const plain = await new Promise<string>((resolve) => {
      https
        .get(`${base}/metadata`, (res) => {
          res.resume();
          resolve(`answered ${res.statusCode}`);
        })
        .on("error", (e: NodeJS.ErrnoException) => resolve(e.code ?? "error"));
    });
    expect(plain).not.toStartWith("answered");
    // Another address can't borrow the connection's client (same-origin rule).
    expect(() => client(caPem).url("https://example.org/fhir/metadata")).toThrow(RemoteError);
  });
});
