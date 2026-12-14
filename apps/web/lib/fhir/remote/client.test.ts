// Stub-server tests for the OpenEMR client (P3-A): error paths, token rotation, export polling,
// address rules. Made-up data only.
import { afterEach, describe, expect, test } from "bun:test";
import { createPublicKey, createVerify } from "node:crypto";
import { keyForTesting, decryptSecret, encryptSecret } from "../secrets";
import { createFhirClient, readCreateAnswer, transactionTimeOf, type FhirClientConfig } from "./client";
import { sendSupport, toV1 } from "./discovery";
import { versionFromApi } from "./openemrInfo";
import { clientFromConnection, openEmrApiBase } from "./connection";
import { parseRetryAfter } from "./errors";
import { ndjsonLines, waitForExport } from "./export";
import { generatePullKeyPair, signClientAssertion, type PullKeyPair } from "./keys";
import { registerPullClient, registerSendClient } from "./register";
import { startStub, type Stub, type StubReply, type StubRequest } from "./stubServer";
import { grantsPrescriptionApi, PRESCRIPTION_SCOPE_V2, RemoteError, SEND_SCOPES_V2, type ExportPoll } from "./types";
import type { FhirConnection } from "@/db/schema/dataExchange";

let stubs: Stub[] = [];
afterEach(async () => {
  await Promise.all(stubs.map((s) => s.close()));
  stubs = [];
});

let keys: PullKeyPair;
const keysReady = generatePullKeyPair().then((k) => (keys = k));

interface FakeState {
  refresh: string;
  rotations: number;
  pullTokens: number;
  log: string[];
  badAssertions: number;
}

/** A fake OpenEMR: SMART config, metadata, token endpoint with rotation (V6); `routes` for the rest. */
async function fakeOpenEmr(
  routes: (req: StubRequest, stub: Stub) => StubReply | undefined | Promise<StubReply | undefined>,
  state: FakeState = { refresh: "rt-0", rotations: 0, pullTokens: 0, log: [], badAssertions: 0 },
) {
  const stub = await startStub(async (req, s) => {
    const fhir = "/apis/default/fhir";
    if (req.path === `${fhir}/.well-known/smart-configuration`) {
      return {
        json: {
          authorization_endpoint: `${s.origin}/oauth2/default/authorize`,
          token_endpoint: `${s.origin}/oauth2/default/token`,
          scopes_supported: ["openid", "system/Patient.rs", "user/Patient.cud"],
          token_endpoint_auth_methods_supported: ["client_secret_post", "private_key_jwt"],
        },
      };
    }
    if (req.path === "/oauth2/default/token") {
      const form = new URLSearchParams(req.body);
      if (form.get("grant_type") === "client_credentials") {
        const [h, c, sig] = (form.get("client_assertion") ?? "").split(".");
        const ok = createVerify("RSA-SHA384")
          .update(`${h}.${c}`)
          .verify(createPublicKey({ key: keys.publicJwk as import("node:crypto").JsonWebKey, format: "jwk" }), Buffer.from(sig ?? "", "base64url"));
        const claims = JSON.parse(Buffer.from(c, "base64url").toString());
        if (!ok || claims.aud !== `${s.origin}/oauth2/default/token`) {
          state.badAssertions++;
          return { status: 401, json: { error: "invalid_client" } };
        }
        state.pullTokens++;
        return { json: { access_token: `pull-at-${state.pullTokens}`, expires_in: 60, token_type: "Bearer" } };
      }
      if (form.get("grant_type") === "refresh_token") {
        if (form.get("refresh_token") !== state.refresh) {
          return { status: 401, json: { error: "invalid_request", error_description: "The refresh token is invalid." } };
        }
        state.rotations++;
        state.refresh = `rt-${state.rotations}`;
        state.log.push(`rotated:${state.refresh}`);
        return { json: { access_token: `send-at-${state.rotations}`, refresh_token: state.refresh, expires_in: 3600 } };
      }
    }
    const r = await routes(req, s);
    return r ?? { status: 404, json: { resourceType: "OperationOutcome", issue: [{ severity: "error", code: "not-found" }] } };
  });
  stubs.push(stub);
  return { stub, state };
}

function client(stub: Stub, state: FakeState, extra: Partial<FhirClientConfig> = {}) {
  const saved: string[] = [];
  const c = createFhirClient({
    baseUrl: stub.baseUrl,
    pull: { clientId: "pull-client", keyId: keys.keyId, privateJwk: keys.privateJwk },
    send: { clientId: "send-client", clientSecret: "s3cret", refreshToken: state.refresh },
    saveRefreshToken: async (t) => {
      await new Promise((r) => setTimeout(r, 30));
      saved.push(t);
      state.log.push(`saved:${t}`);
    },
    http: { nodeEnv: "test", timeoutMs: 2000, idleTimeoutMs: 2000, ...(extra.http ?? {}) },
    ...extra,
  } as FhirClientConfig);
  return { c, saved };
}

async function caught(p: Promise<unknown>): Promise<RemoteError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof RemoteError) return e;
    throw e;
  }
  throw new Error("expected a RemoteError");
}

const P = "/apis/default/fhir";

describe("errors from the server", () => {
  test("401 refreshes once, then is an auth error", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) => (req.path === `${P}/Patient/p1` ? { status: 401, body: "" } : undefined));
    const { c, saved } = client(stub, state);
    const e = await caught(c.read("Patient", "p1"));
    expect(e.kind).toBe("auth");
    expect(e.details.status).toBe(401);
    expect(stub.requests.filter((r) => r.path === `${P}/Patient/p1`).length).toBe(2);
    expect(saved).toEqual(["rt-1", "rt-2"]);
  });

  test("400 OperationOutcome is validation; 405 not-supported is version; server words stay in serverMessage", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) => {
      if (req.path === `${P}/Condition`) {
        return { status: 400, json: { resourceType: "OperationOutcome", issue: [{ severity: "error", code: "invalid", diagnostics: "Invalid FHIR resource for Made-up Person" }] } };
      }
      if (req.path === `${P}/Procedure`) {
        return { status: 405, json: { resourceType: "OperationOutcome", issue: [{ severity: "error", code: "not-supported", diagnostics: "FHIR Procedure writes are not yet supported" }] } };
      }
    });
    const { c } = client(stub, state);
    const e = await caught(c.create({ resourceType: "Condition", subject: { reference: "Patient/x" } }));
    expect(e.kind).toBe("validation");
    expect(e.details.status).toBe(400);
    expect(e.details.serverMessage).toContain("Made-up Person");
    expect(e.message).not.toContain("Made-up");
    expect(e.message).toContain("invalid");
    const v = await caught(c.create({ resourceType: "Procedure", status: "completed", subject: { reference: "Patient/x" } }));
    expect(v.kind).toBe("version");
  });

  test("400 validationErrors is validation with the field names", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) =>
      req.path === `${P}/Patient` && req.method === "POST"
        ? {
            status: 400,
            json: {
              validationErrors: {
                lname: { "LengthBetween::TOO_SHORT": "Last Name must be 2 characters or longer" },
                sex: { "NotEmpty::EMPTY_VALUE": "Gender must not be empty" },
              },
            },
          }
        : undefined,
    );
    const { c } = client(stub, state);
    const e = await caught(c.create({ resourceType: "Patient", name: [{ use: "official", family: "Q", given: ["Madeup"] }] }));
    expect(e.kind).toBe("validation");
    expect(e.details.fields).toEqual(["lname", "sex"]);
    expect(e.message).toBe("Patient create refused (400): fields lname, sex");
    expect(e.details.serverMessage).toContain("Last Name must be 2 characters");
  });

  test("429 with Retry-After and 500 are transient", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) => {
      if (req.path === `${P}/Patient/busy`) return { status: 429, headers: { "retry-after": "7" }, body: "slow down" };
      if (req.path === `${P}/Patient/broken`) return { status: 500, body: "<html>error for Made-up Person</html>" };
    });
    const { c } = client(stub, state);
    const busy = await caught(c.read("Patient", "busy"));
    expect([busy.kind, busy.details.retryAfter]).toEqual(["transient", 7]);
    const broken = await caught(c.read("Patient", "broken"));
    expect([broken.kind, broken.details.status]).toEqual(["transient", 500]);
    expect(broken.message).not.toContain("Made-up");
    expect(parseRetryAfter(new Date(Date.UTC(2026, 0, 1, 0, 0, 30)).toUTCString(), new Date(Date.UTC(2026, 0, 1)))).toBe(30);
  });

  test("404 is not_found; a redirect is not followed", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req, s) =>
      req.path === `${P}/Patient/moved` ? { status: 302, headers: { location: `${s.origin}/elsewhere` } } : undefined,
    );
    const { c } = client(stub, state);
    expect((await caught(c.read("Patient", "gone"))).kind).toBe("not_found");
    const moved = await caught(c.read("Patient", "moved"));
    expect([moved.kind, moved.details.status]).toEqual(["connection", 302]);
    expect(stub.requests.some((r) => r.path === "/elsewhere")).toBe(false);
  });

  test("no answer in time is transient", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) => (req.path === `${P}/Patient/slow` ? { delayMs: 400, json: {} } : undefined));
    const { c } = client(stub, state, { http: { nodeEnv: "test", timeoutMs: 150 } });
    const e = await caught(c.read("Patient", "slow"));
    expect(e.kind).toBe("transient");
  });
});

describe("send sign-in: refresh token rotation (V6)", () => {
  test("the rotated refresh token is saved before the access token is used", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) => {
      if (req.path === `${P}/Patient/p1`) {
        state.log.push(`GET Patient with ${req.headers.authorization}`);
        return { json: { resourceType: "Patient", id: "p1", meta: { lastUpdated: "2026-12-13T10:00:00Z" } } };
      }
    });
    const { c, saved } = client(stub, state);
    await c.read("Patient", "p1");
    await c.read("Patient", "p1");
    expect(state.log).toEqual(["rotated:rt-1", "saved:rt-1", "GET Patient with Bearer send-at-1", "GET Patient with Bearer send-at-1"]);
    expect(saved).toEqual(["rt-1"]);
  });

  test("a replaced or revoked refresh token is an auth error and nothing is saved", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr(() => ({ json: { resourceType: "Patient", id: "p1" } }));
    const { c, saved } = client(stub, state, { send: { clientId: "send-client", clientSecret: "s3cret", refreshToken: "rt-revoked" } });
    const e = await caught(c.read("Patient", "p1"));
    expect(e.kind).toBe("auth");
    expect(e.message).toContain("sign in to OpenEMR again");
    expect(e.details.serverMessage).toContain("refresh token is invalid");
    expect(saved).toEqual([]);
    expect(stub.requests.some((r) => r.path === `${P}/Patient/p1`)).toBe(false);
  });

  test("a stored connection saves the rotated token encrypted", async () => {
    await keysReady;
    const key = keyForTesting("k".repeat(40));
    const { stub, state } = await fakeOpenEmr(() => ({ json: { resourceType: "Patient", id: "p1" } }));
    const patches: Array<Record<string, unknown>> = [];
    const row = {
      id: "00000000-0000-4000-8000-000000000001",
      baseUrl: stub.baseUrl,
      privateNetwork: false,
      pullClientId: "pull-client",
      pullKeyId: keys.keyId,
      pullPrivateKeyEnc: encryptSecret(JSON.stringify(keys.privateJwk), key),
      sendClientId: "send-client",
      sendClientSecretEnc: encryptSecret("s3cret", key),
      refreshTokenEnc: encryptSecret("rt-0", key),
    } as unknown as FhirConnection;
    const c = clientFromConnection(row, { key, saveRow: async (p) => void patches.push(p), http: { nodeEnv: "test" } });
    await c.read("Patient", "p1");
    expect(patches.length).toBe(1);
    expect(String(patches[0].refreshTokenEnc)).not.toContain("rt-1");
    expect(decryptSecret(String(patches[0].refreshTokenEnc), key)).toBe("rt-1");
    expect(openEmrApiBase(stub.baseUrl)).toBe(`${stub.origin}/apis/default/api`);
  });
});

describe("pull: signed JWT and bulk export", () => {
  test("client_credentials with a JWT signed by the stored key; token reused while valid", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) =>
      req.path === `${P}/MedicationRequest` ? { json: { resourceType: "Bundle", type: "searchset", entry: [] } } : undefined,
    );
    const { c } = client(stub, state);
    await c.searchByPatient("MedicationRequest", "p1");
    await c.searchByPatient("MedicationRequest", "p2");
    expect(state.pullTokens).toBe(1);
    expect(state.badAssertions).toBe(0);
    const jwt = signClientAssertion({ clientId: "x", keyId: keys.keyId, privateJwk: keys.privateJwk }, "https://emr.example.org/t");
    expect(JSON.parse(Buffer.from(jwt.split(".")[0], "base64url").toString())).toEqual({ alg: "RS384", kid: keys.keyId, typ: "JWT" });
  });

  test("slow export: polls honour Retry-After, back off without it, then stream the files", async () => {
    await keysReady;
    let polls = 0;
    const { stub, state } = await fakeOpenEmr((req, s) => {
      if (req.path === `${P}/$export`) {
        expect(req.query.get("_type")).toBeNull();
        expect(req.headers.prefer).toBe("respond-async");
        return { status: 202, headers: { "content-location": `${s.origin}${P}/$bulkdata-status?job=j1` } };
      }
      if (req.path === `${P}/$bulkdata-status`) {
        polls++;
        if (polls === 1) return { status: 202, headers: { "retry-after": "3", "x-progress": "working" } };
        if (polls === 2) return { status: 202 };
        return {
          json: {
            transactionTime: "2026-12-13T09:00:00Z",
            requiresAccessToken: true,
            output: [{ type: "Patient", url: `${s.origin}${P}/Binary/f1`, count: 3 }],
          },
        };
      }
      if (req.path === `${P}/Binary/f1`) {
        expect(req.headers.authorization).toBe("Bearer pull-at-1");
        return {
          headers: { "content-type": "application/fhir+ndjson" },
          chunks: [
            { data: '{"resourceType":"Patient","id":"a"}\n{"resourceType":"Pat', delayMs: 100 },
            { data: 'ient","id":"b"}\n', delayMs: 100 },
            { data: '{"resourceType":"Patient","id":"c"}', delayMs: 100 },
          ],
        };
      }
    });
    const { c } = client(stub, state, { http: { nodeEnv: "test", idleTimeoutMs: 1000 } });
    const handle = await c.startExport({ since: "2026-01-01T00:00:00Z" });
    expect(stub.requests.find((r) => r.path === `${P}/$export`)?.query.get("_since")).toBe("2026-01-01T00:00:00Z");
    const sleeps: number[] = [];
    const seen: ExportPoll[] = [];
    const done = await waitForExport(c, handle, { sleep: async (ms) => void sleeps.push(ms), onPoll: (p) => seen.push(p) });
    expect(sleeps).toEqual([3000, 2000]);
    expect(seen[0]).toEqual({ state: "running", retryAfter: 3, progress: "working" });
    expect(done.transactionTime).toBe("2026-12-13T09:00:00Z");
    const ids: string[] = [];
    for await (const line of ndjsonLines(await c.downloadExportFile(done.files[0].url))) ids.push(JSON.parse(line).id);
    expect(ids).toEqual(["a", "b", "c"]);
  });

  test("an export file that stops sending is transient", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) =>
      req.path === `${P}/Binary/f1` ? { chunks: [{ data: "{}\n", delayMs: 0 }, { data: "{}\n", delayMs: 600 }] } : undefined,
    );
    const { c } = client(stub, state, { http: { nodeEnv: "test", idleTimeoutMs: 200 } });
    const stream = await c.downloadExportFile(`${stub.baseUrl}/Binary/f1`);
    const e = await caught((async () => {
      for await (const _ of ndjsonLines(stream)) void _;
    })());
    expect(e.kind).toBe("transient");
  });

  test("searchByPatient follows next links on the same server", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req, s) => {
      if (req.path !== `${P}/MedicationRequest`) return undefined;
      const page2 = req.query.get("page") === "2";
      return {
        json: {
          resourceType: "Bundle",
          type: "searchset",
          entry: [{ resource: { resourceType: "MedicationRequest", id: page2 ? "m2" : "m1" }, search: { mode: "match" } }],
          link: page2 ? [] : [{ relation: "next", url: `${s.origin}${P}/MedicationRequest?patient=p1&page=2` }],
        },
      };
    });
    const { c } = client(stub, state);
    const b = await c.searchByPatient("MedicationRequest", "p1");
    expect(b.entry?.map((e) => e.resource?.id)).toEqual(["m1", "m2"]);
  });

  test("readBinary: the export's relative /fhir/Binary address, a size limit, other addresses refused", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) => {
      if (req.path === `${P}/Binary/doc-1`) return { status: 200, headers: { "content-type": "text/plain;charset=utf-8" }, body: "Made-up letter text" };
      if (req.path === `${P}/Binary/doc-big`) return { status: 200, headers: { "content-type": "text/plain" }, body: "x".repeat(5000) };
    });
    const { c } = client(stub, state);
    const rel = await c.readBinary!("/fhir/Binary/doc-1", 1000);
    expect(new TextDecoder().decode(rel.bytes)).toBe("Made-up letter text");
    expect(rel.contentType).toContain("text/plain");
    expect((await c.readBinary!(`${stub.baseUrl}/Binary/doc-1`, 1000)).tooLarge).toBe(false);
    expect((await c.readBinary!("/fhir/Binary/doc-big", 1000)).tooLarge).toBe(true);
    expect((await caught(c.readBinary!("/fhir/Patient/p1", 1000))).kind).toBe("validation");
    expect((await caught(c.readBinary!("https://elsewhere.example.org/fhir/Binary/doc-1", 1000))).kind).toBe("connection");
  });
});

describe("create and update answer with OpenEMR's keys (V1, V7)", () => {
  test("Patient {pid, uuid}, Encounter {eid, euuid}; lastUpdated read back", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) => {
      if (req.path === `${P}/Patient` && req.method === "POST") {
        expect(JSON.parse(req.body).id).toBeUndefined();
        return { status: 201, json: { pid: 12, uuid: "9d0c4c4e-0000-4000-8000-000000000012" } };
      }
      if (req.path === `${P}/Encounter` && req.method === "POST") return { status: 201, json: { eid: 5, euuid: "enc-5", pid: 12 } };
      if (req.path === `${P}/Patient/9d0c4c4e-0000-4000-8000-000000000012` && req.method === "GET") {
        return { json: { resourceType: "Patient", id: "9d0c4c4e-0000-4000-8000-000000000012", meta: { versionId: "1", lastUpdated: "2026-12-13T10:00:01Z" } } };
      }
      if (req.path === `${P}/Patient/9d0c4c4e-0000-4000-8000-000000000012` && req.method === "PUT") return { json: { resourceType: "Patient", id: "x" } };
      if (req.path === `${P}/Encounter/enc-5`) return { status: 503 };
    });
    const { c } = client(stub, state);
    const created = await c.create({ resourceType: "Patient", id: "local-id", name: [{ use: "official", family: "Madeup", given: ["Test"] }] });
    expect(created).toEqual({ id: "9d0c4c4e-0000-4000-8000-000000000012", altId: "12", lastUpdated: "2026-12-13T10:00:01Z" });
    // The read-back fails: the create still counts, lastUpdated is null.
    const enc = await c.create({ resourceType: "Encounter", status: "finished", class: { code: "AMB" } });
    expect(enc).toEqual({ id: "enc-5", altId: "5", lastUpdated: null });
    expect(readCreateAnswer("Condition", { id: 44, uuid: "c-44" }, null)).toEqual({ id: "c-44", altId: "44", lastUpdated: null });
    expect(readCreateAnswer("Observation", { uuid: "o-1" }, null)).toEqual({ id: "o-1", altId: null, lastUpdated: null });
    expect(readCreateAnswer("Patient", {}, "https://emr.example.org/fhir/Patient/p-9/_history/1").id).toBe("p-9");
    const updated = await c.update({ resourceType: "Patient", id: "9d0c4c4e-0000-4000-8000-000000000012", gender: "female" });
    expect(updated.lastUpdated).toBe("2026-12-13T10:00:01Z");
  });

  test("a 2xx create without any id is a version error, not something to retry", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) => (req.path === `${P}/Patient` ? { status: 201, body: "" } : undefined));
    const { c } = client(stub, state);
    expect((await caught(c.create({ resourceType: "Patient" }))).kind).toBe("version");
  });
});

describe("address safety", () => {
  test("export status and file URLs on another origin are refused", async () => {
    await keysReady;
    const { stub, state } = await fakeOpenEmr((req) => {
      if (req.path === `${P}/$export`) return { status: 202, headers: { "content-location": "https://elsewhere.example.org/status" } };
      if (req.path === `${P}/$bulkdata-status`) return { json: { output: [{ type: "Patient", url: "https://elsewhere.example.org/f1" }] } };
    });
    const { c } = client(stub, state);
    expect((await caught(c.startExport())).kind).toBe("connection");
    expect((await caught(c.pollExport({ statusUrl: `${stub.baseUrl}/$bulkdata-status`, startedAt: new Date().toISOString() }))).kind).toBe("connection");
    expect((await caught(c.downloadExportFile("https://elsewhere.example.org/f1"))).kind).toBe("connection");
  });

  test("a SMART endpoint on another origin fails discovery", async () => {
    const stub = await startStub((req) =>
      req.path.endsWith("/.well-known/smart-configuration")
        ? { json: { token_endpoint: "https://elsewhere.example.org/token" } }
        : { json: { resourceType: "CapabilityStatement" } },
    );
    stubs.push(stub);
    const c = createFhirClient({ baseUrl: stub.baseUrl, http: { nodeEnv: "test" } });
    expect((await caught(c.capabilities())).kind).toBe("connection");
  });

  test("every resolved address is checked: metadata, private and loopback names are refused", async () => {
    const resolveTo = (addrs: string[]) => async () => addrs.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
    for (const [addrs, allowPrivate] of [
      [["93.184.216.34", "169.254.169.254"], true],
      [["10.0.0.7"], false],
      [["127.0.0.1"], true],
      [["fe80::1"], true],
    ] as const) {
      const c = createFhirClient({ baseUrl: "https://emr.example.org/apis/default/fhir", allowPrivate, http: { nodeEnv: "production", resolve: resolveTo([...addrs]) } });
      const e = await caught(c.capabilities());
      expect([addrs.join(","), e.kind, e.message]).toEqual([addrs.join(","), "connection", "The server's name points to an address that can't be used."]);
    }
    expect(() => createFhirClient({ baseUrl: "http://emr.example.org/fhir", http: { nodeEnv: "production" } })).toThrow(RemoteError);
  });
});

describe("registration (V8)", () => {
  test("7.0.x: drops private_key_jwt, falls back to SMART v1 scopes, accepts 200", async () => {
    await keysReady;
    const bodies: Array<Record<string, unknown>> = [];
    const stub = await startStub((req) => {
      const body = JSON.parse(req.body || "{}");
      bodies.push(body);
      if (body.token_endpoint_auth_method === "private_key_jwt") {
        return { status: 400, json: { error: "invalid_client_metadata", error_description: "token_endpoint_auth_method not supported" } };
      }
      if (String(body.scope).includes(".rs")) return { status: 400, json: { error: "invalid_scope" } };
      return { status: 200, json: { client_id: "c-70", client_secret: body.jwks ? undefined : "sec" } };
    });
    stubs.push(stub);
    const c = createFhirClient({ baseUrl: stub.baseUrl, http: { nodeEnv: "test" } });
    const target = { registrationUrl: `${stub.origin}/oauth2/default/registration`, scopesSupported: [] };
    const pull = await registerPullClient(c.http, target, { publicJwk: keys.publicJwk, redirectUri: "https://firstline.example.org/cb" });
    expect(pull.clientId).toBe("c-70");
    expect(pull.scopes).toContain("system/Patient.read");
    expect(pull.scopes).not.toContain("system/Patient.rs");
    const last = bodies[bodies.length - 1];
    expect(last.token_endpoint_auth_method).toBeUndefined();
    expect((last.jwks as { keys: Array<{ kid: string; d?: string }> }).keys[0]).toMatchObject({ kid: keys.keyId });
    expect((last.jwks as { keys: Array<{ d?: string }> }).keys[0].d).toBeUndefined();
    // A server advertising v1 scopes gets them on the first try.
    const before = bodies.length;
    const send = await registerSendClient(c.http, { ...target, scopesSupported: ["user/Patient.write", "user/Patient.read"] }, { redirectUri: "https://firstline.example.org/cb" });
    expect(bodies.length - before).toBe(1);
    expect(send).toMatchObject({ clientId: "c-70", clientSecret: "sec" });
    expect(send.scopes).toContain("user/Patient.write");
  });
});

describe("OpenEMR facts the metadata doesn't carry", () => {
  test("transactionTime as PHP DateTime JSON (8.6.0) or text", () => {
    expect(transactionTimeOf({ date: "2026-12-13 10:10:56.000000", timezone_type: 3, timezone: "UTC" })).toBe("2026-12-13T10:10:56.000Z");
    expect(transactionTimeOf({ date: "2026-12-13 12:10:56.000000", timezone_type: 1, timezone: "+02:00" })).toBe("2026-12-13T10:10:56.000Z");
    expect(transactionTimeOf({ date: "2026-07-01 12:00:00.000000", timezone_type: 3, timezone: "Europe/Berlin" })).toBe("2026-07-01T10:00:00.000Z");
    expect(transactionTimeOf("2026-12-13T10:10:56Z")).toBe("2026-12-13T10:10:56Z");
    expect(transactionTimeOf({ date: "soon" })).toBeUndefined();
  });
  test("version from /api/version; send support with and without a version", () => {
    expect(versionFromApi({ v_major: 8, v_minor: 6, v_patch: 0, v_realpatch: 0, v_tag: "" })).toBe("8.6.0");
    expect(versionFromApi({ data: { v_major: "7", v_minor: "0", v_patch: "2", v_realpatch: "1" } })).toBe("7.0.2.1");
    expect(versionFromApi({ error: "x" })).toBeNull();
    const writes = { Patient: ["create"], Condition: ["create"], AllergyIntolerance: ["create"] };
    expect(sendSupport({ software: "OpenEMR", version: null, resources: writes }).ok).toBe(true);
    expect(sendSupport({ software: "OpenEMR", version: null, resources: { Patient: ["create"] } }).ok).toBe(false);
    expect(sendSupport({ software: "OpenEMR", version: "7.0.0", resources: writes })).toMatchObject({ ok: false });
    expect(sendSupport({ software: "OpenEMR", version: "8.6.0", resources: writes }).ok).toBe(true);
    expect(toV1(["system/Patient.rs", "user/Patient.cud", "openid"])).toEqual(["system/Patient.read", "user/Patient.write", "openid"]);
    expect(toV1([PRESCRIPTION_SCOPE_V2])).toEqual(["user/prescription.read", "user/prescription.write"]);
  });

  test("sending asks for OpenEMR's prescription permission; a sign-in without it can't send prescriptions (Q109)", () => {
    expect(SEND_SCOPES_V2).toContain("user/prescription.crds");
    expect(grantsPrescriptionApi("openid user/prescription.crds user/Patient.cud")).toBe(true);
    expect(grantsPrescriptionApi("openid user/prescription.read user/prescription.write")).toBe(true);
    expect(grantsPrescriptionApi("openid user/Patient.cud user/medication.cruds")).toBe(false);
    expect(grantsPrescriptionApi("user/prescription.rs")).toBe(false);
    expect(grantsPrescriptionApi("user/prescription.cs")).toBe(false);
    expect(grantsPrescriptionApi(null)).toBe(false);
  });
});
