import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tls from "node:tls";
import { createRemoteHttp } from "./http";
import {
  checkServerCertificate,
  describeCertificate,
  fingerprintOf,
  matchPinnedCertificate,
  normalizeFingerprint,
  PinnedCertificateError,
  pinRefusalMessage,
  PIN_MESSAGES,
} from "./pinnedCert";
import { RemoteError } from "./types";

// "Trust this server's certificate" (Q35): the fingerprint matcher (exact match, then the host
// name, then the dates) and the requests: a pinned connection sends nothing to a server whose
// certificate doesn't match, and the local-test skip can't loosen it.

const FIX = join(import.meta.dir, "__fixtures__", "ca");
const der = (name: string) => new X509Certificate(readFileSync(join(FIX, name))).raw;
const NOW = new Date("2026-12-13T12:00:00Z");
/** self-signed-server.crt: CN/DNS localhost, 2026-12-01 to 2027-12-01. */
const SELF = der("self-signed-server.crt");
const SELF_FP = "E8:84:E3:57:CB:4A:0B:A6:79:D4:28:94:07:9F:D2:DA:E6:1F:10:BC:16:CC:A0:F7:25:B9:DC:16:5F:E5:1C:12";
/** One hex digit different. */
const OTHER_FP = SELF_FP.replace(/2$/, "3");

describe("fingerprints", () => {
  test("normalised to colon-separated upper-case hex; anything else is refused", () => {
    expect(normalizeFingerprint(SELF_FP.toLowerCase())).toBe(SELF_FP);
    expect(normalizeFingerprint(SELF_FP.replace(/:/g, ""))).toBe(SELF_FP);
    expect(normalizeFingerprint(SELF_FP.replace(/:/g, " "))).toBe(SELF_FP);
    for (const bad of ["", "AB:CD", `${SELF_FP}:00`, SELF_FP.replace("E8", "G8"), null, 42, { fingerprint256: SELF_FP }]) {
      expect(normalizeFingerprint(bad)).toBeNull();
    }
  });

  test("SHA-256 of the DER bytes, the same as the certificate's own fingerprint", () => {
    expect(fingerprintOf(SELF)).toBe(SELF_FP);
    expect(fingerprintOf(der("leaf.crt"))).toBe(new X509Certificate(der("leaf.crt")).fingerprint256);
  });
});

describe("matchPinnedCertificate", () => {
  test("the exact certificate, for its host, within its dates: accepted", () => {
    expect(matchPinnedCertificate({ raw: SELF, pin: SELF_FP, hostname: "localhost", now: NOW })).toEqual({ ok: true });
    expect(matchPinnedCertificate({ raw: SELF, pin: SELF_FP.toLowerCase(), hostname: "LOCALHOST", now: NOW })).toEqual({ ok: true });
    const leaf = der("leaf.crt");
    expect(matchPinnedCertificate({ raw: leaf, pin: fingerprintOf(leaf), hostname: "emr.example.org", now: NOW })).toEqual({ ok: true });
  });

  test("any other certificate: refused as changed, whatever else is true of it", () => {
    const changed = { ok: false, reason: "changed", message: PIN_MESSAGES.changed };
    expect(matchPinnedCertificate({ raw: SELF, pin: OTHER_FP, hostname: "localhost", now: NOW })).toEqual(changed);
    expect(matchPinnedCertificate({ raw: der("leaf.crt"), pin: SELF_FP, hostname: "emr.example.org", now: NOW })).toEqual(changed);
    expect(matchPinnedCertificate({ raw: null, pin: SELF_FP, hostname: "localhost", now: NOW })).toEqual(changed);
    expect(matchPinnedCertificate({ raw: new Uint8Array([1, 2, 3]), pin: SELF_FP, hostname: "localhost", now: NOW })).toEqual(changed);
    expect(matchPinnedCertificate({ raw: SELF, pin: "not a fingerprint", hostname: "localhost", now: NOW })).toEqual(changed);
  });

  test("the right certificate for another host name: refused with that reason", () => {
    expect(matchPinnedCertificate({ raw: SELF, pin: SELF_FP, hostname: "emr.example.org", now: NOW })).toEqual({
      ok: false,
      reason: "wrong_name",
      message: PIN_MESSAGES.wrongName("emr.example.org"),
    });
    expect(matchPinnedCertificate({ raw: SELF, pin: SELF_FP, hostname: "[::1]", now: NOW })).toMatchObject({ reason: "wrong_name" });
    // Only the certificate's own names count: a sub-domain isn't covered.
    expect(matchPinnedCertificate({ raw: SELF, pin: SELF_FP, hostname: "x.localhost", now: NOW })).toMatchObject({ reason: "wrong_name" });
  });

  test("expired, or not valid yet: refused with the day", () => {
    expect(matchPinnedCertificate({ raw: SELF, pin: SELF_FP, hostname: "localhost", now: new Date("2027-12-02T00:00:00Z") })).toEqual({
      ok: false,
      reason: "expired",
      message: PIN_MESSAGES.expired("2027-12-01"),
    });
    expect(matchPinnedCertificate({ raw: SELF, pin: SELF_FP, hostname: "localhost", now: new Date("2026-11-30T00:00:00Z") })).toEqual({
      ok: false,
      reason: "not_yet_valid",
      message: PIN_MESSAGES.notYetValid("2026-12-01"),
    });
  });

  test("describeCertificate: the facts the admin compares, and why it can't be trusted", () => {
    const facts = describeCertificate(SELF, "localhost", { publiclyTrusted: false, now: NOW });
    expect(facts).toEqual({
      subject: "localhost",
      issuer: "localhost",
      validFrom: "2026-12-01T00:00:00.000Z",
      validTo: "2027-12-01T00:00:00.000Z",
      fingerprint256: SELF_FP,
      selfSigned: true,
      namesHost: true,
      publiclyTrusted: false,
      problem: null,
    });
    const elsewhere = describeCertificate(SELF, "emr.example.org", { publiclyTrusted: true, now: NOW });
    expect(elsewhere?.namesHost).toBe(false);
    expect(elsewhere?.publiclyTrusted).toBe(false);
    expect(elsewhere?.problem).toBe(PIN_MESSAGES.wrongName("emr.example.org"));
    expect(describeCertificate(SELF, "localhost", { publiclyTrusted: false, now: new Date("2028-01-01") })?.problem).toBe(
      PIN_MESSAGES.expired("2027-12-01"),
    );
    expect(describeCertificate(new Uint8Array([0]), "localhost", { publiclyTrusted: false })).toBeNull();
  });

  test("a pin refusal is a connection error that carries its plain reason", () => {
    const err = new PinnedCertificateError("changed", PIN_MESSAGES.changed);
    expect(err).toBeInstanceOf(RemoteError);
    expect(err.kind).toBe("connection");
    expect(pinRefusalMessage(err)).toBe(PIN_MESSAGES.changed);
    expect(pinRefusalMessage(new RemoteError("connection", "no route"))).toBeNull();
  });
});

describe("pinned connections can't be configured loosely", () => {
  test("a stored value that isn't a fingerprint refuses every request instead of skipping the check", () => {
    expect(() => createRemoteHttp({ baseUrl: "https://emr.example.org/fhir", pinnedCertificateSha256: "nope" })).toThrow(
      PIN_MESSAGES.changed,
    );
  });

  test("own certificate authority and a pinned certificate exclude each other", () => {
    const ca = readFileSync(join(FIX, "ca.crt"), "utf8");
    expect(() =>
      createRemoteHttp({ baseUrl: "https://emr.example.org/fhir", caCertificate: ca, pinnedCertificateSha256: SELF_FP }),
    ).toThrow(PIN_MESSAGES.bothChoices);
  });
});

describe("the certificate check obeys the connection's address rules", () => {
  const none = async () => {
    throw new Error("must not resolve");
  };
  test("http, a private address without the box ticked, and loopback in production are refused before any connection", async () => {
    const cases: Array<[string, Parameters<typeof checkServerCertificate>[0]]> = [
      ["https only", { baseUrl: "http://localhost:9/apis/default/fhir", nodeEnv: "development", resolve: none }],
      ["private", { baseUrl: "https://10.0.0.5/apis/default/fhir", nodeEnv: "production", resolve: none }],
      ["loopback in production", { baseUrl: "https://localhost:9/apis/default/fhir", nodeEnv: "production", resolve: none }],
      ["credentials", { baseUrl: "https://a:b@emr.example.org/apis/default/fhir", nodeEnv: "production", resolve: none }],
    ];
    for (const [what, input] of cases) {
      const err = await checkServerCertificate(input).then(() => null, (e: unknown) => e);
      expect({ what, err: err instanceof RemoteError }).toEqual({ what, err: true });
    }
  });

  test("a name that resolves to a link-local or private address is refused", async () => {
    for (const address of ["169.254.10.10", "10.1.2.3"]) {
      const err = await checkServerCertificate({
        baseUrl: "https://emr.example.org/apis/default/fhir",
        nodeEnv: "production",
        resolve: async () => [{ address, family: 4 }],
        timeoutMs: 2_000,
      }).then(() => null, (e: unknown) => e);
      expect((err as RemoteError)?.message).toBe("The server's name points to an address that can't be used.");
    }
  });
});

// Local TLS servers with certificates made for this test (needs openssl). Each records every byte
// it receives after the handshake, so a refused connection is seen to have sent nothing.
const OPENSSL = ["/opt/homebrew/opt/openssl@3/bin/openssl", "openssl"].find(
  (bin) => spawnSync(bin, ["version"], { encoding: "utf8" }).status === 0,
);

interface TestServer {
  base: string;
  port: number;
  received: Buffer[];
  connections: number;
  close(): void;
}

function startServer(key: Buffer, cert: Buffer): Promise<TestServer> {
  const received: Buffer[] = [];
  const state = { connections: 0 };
  const server = tls.createServer({ key, cert }, (socket) => {
    state.connections++;
    let seen = "";
    socket.on("data", (d: Buffer) => {
      received.push(d);
      seen += d.toString("latin1");
      if (seen.includes("\r\n\r\n")) {
        const body = '{"resourceType":"CapabilityStatement"}';
        socket.end(`HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n${body}`);
      }
    });
    socket.on("error", () => {});
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      const port = (server.address() as AddressInfo).port;
      resolve({
        base: `https://localhost:${port}/apis/default/fhir`,
        port,
        received,
        get connections() {
          return state.connections;
        },
        close: () => server.close(),
      });
    }),
  );
}

describe.skipIf(!OPENSSL)("pinned requests against local TLS servers", () => {
  let dir = "";
  const certs: Record<string, { key: Buffer; cert: Buffer; fp: string }> = {};
  let a: TestServer;
  let wrongName: TestServer;

  const ssl = (...args: string[]) => {
    const r = spawnSync(OPENSSL!, args, { cwd: dir, encoding: "utf8" });
    if (r.status !== 0) throw new Error(`openssl ${args[0]} failed: ${r.stderr}`);
  };

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "fl-pin-test-"));
    const make = (name: string, cn: string, san: string) => {
      writeFileSync(
        join(dir, `${name}.cnf`),
        `[req]\ndistinguished_name=dn\n[dn]\n[v3]\nbasicConstraints=critical,CA:FALSE\nsubjectAltName=${san}\n`,
      );
      ssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", `${name}.key`, "-out", `${name}.crt`, "-days", "2",
        "-subj", `/CN=${cn}`, "-config", `${name}.cnf`, "-extensions", "v3");
      const cert = readFileSync(join(dir, `${name}.crt`));
      certs[name] = { key: readFileSync(join(dir, `${name}.key`)), cert, fp: new X509Certificate(cert).fingerprint256 };
    };
    make("a", "localhost", "DNS:localhost,IP:127.0.0.1");
    make("b", "localhost", "DNS:localhost,IP:127.0.0.1");
    make("other", "other.example", "DNS:other.example");
    a = await startServer(certs.a.key, certs.a.cert);
    wrongName = await startServer(certs.other.key, certs.other.cert);
  });

  afterAll(() => {
    a?.close();
    wrongName?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const client = (base: string, pin: string | null, extra: { insecureLocalTls?: boolean } = {}) =>
    createRemoteHttp({ baseUrl: base, nodeEnv: "development", pinnedCertificateSha256: pin, timeoutMs: 5_000, ...extra });
  const failure = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e);

  test("the pinned certificate: the request goes through on the checked connection, one connection per request", async () => {
    a.received.length = 0;
    const before = a.connections;
    const res = await client(a.base, certs.a.fp).request("GET", "metadata", { headers: { Authorization: "Bearer made-up" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ resourceType: "CapabilityStatement" });
    expect(Buffer.concat(a.received).toString("latin1")).toContain("GET /apis/default/fhir/metadata");
    expect(a.connections - before).toBe(1);
    // By IP address too, when the certificate names it.
    const byIp = await client(`https://127.0.0.1:${a.port}/apis/default/fhir`, certs.a.fp).request("GET", "metadata");
    expect(byIp.status).toBe(200);
    await byIp.text();
  });

  test("another certificate at the same address: refused as changed, and nothing is sent", async () => {
    a.received.length = 0;
    const err = await failure(
      client(a.base, certs.b.fp).request("POST", "Patient", { headers: { Authorization: "Bearer made-up" }, body: '{"name":"made-up"}' }),
    );
    expect(err).toBeInstanceOf(PinnedCertificateError);
    expect((err as PinnedCertificateError).reason).toBe("changed");
    expect((err as Error).message).toBe(PIN_MESSAGES.changed);
    await Bun.sleep(100);
    expect(a.received).toEqual([]);
  });

  test("the local-test skip doesn't loosen a pinned connection", async () => {
    a.received.length = 0;
    const err = await failure(client(a.base, certs.b.fp, { insecureLocalTls: true }).request("GET", "metadata"));
    expect((err as Error)?.message).toBe(PIN_MESSAGES.changed);
    await Bun.sleep(100);
    expect(a.received).toEqual([]);
    // Without a pin (and without the skip) the self-signed certificate is refused as before.
    const plain = await failure(client(a.base, null).request("GET", "metadata"));
    expect((plain as RemoteError)?.message).toContain("certificate wasn't accepted");
  });

  test("the pinned certificate made out to another name: refused with that reason, nothing sent", async () => {
    wrongName.received.length = 0;
    const err = await failure(client(wrongName.base, certs.other.fp).request("GET", "metadata"));
    expect(err).toBeInstanceOf(PinnedCertificateError);
    expect((err as PinnedCertificateError).reason).toBe("wrong_name");
    expect((err as Error).message).toBe(PIN_MESSAGES.wrongName("localhost"));
    await Bun.sleep(100);
    expect(wrongName.received).toEqual([]);
  });

  test("Check certificate: the facts from a handshake only (no request sent)", async () => {
    a.received.length = 0;
    const facts = await checkServerCertificate({ baseUrl: a.base, nodeEnv: "development" });
    expect(facts.fingerprint256).toBe(certs.a.fp);
    expect(facts.subject).toBe("localhost");
    expect(facts.selfSigned).toBe(true);
    expect(facts.namesHost).toBe(true);
    expect(facts.publiclyTrusted).toBe(false);
    expect(facts.problem).toBeNull();
    await Bun.sleep(100);
    expect(a.received).toEqual([]);
    const other = await checkServerCertificate({ baseUrl: wrongName.base, nodeEnv: "development" });
    expect(other.problem).toBe(PIN_MESSAGES.wrongName("localhost"));
  });

  test("nothing listening: a plain transient error", async () => {
    const port = a.port;
    a.close();
    const err = await failure(checkServerCertificate({ baseUrl: `https://localhost:${port}/fhir`, nodeEnv: "development", timeoutMs: 2_000 }));
    expect((err as RemoteError)?.kind).toBe("transient");
    const req = await failure(client(`https://localhost:${port}/fhir`, certs.a.fp).request("GET", "metadata"));
    expect((req as RemoteError)?.kind).toBe("transient");
  });
});
