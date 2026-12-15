// The token route against a real Postgres (Phase 7 → P7-A: RD3, RD5, RD12, RD16). Runs only when
// FHIRAPI_TEST_DATABASE_URL points at a scratch database with no API client, built with
// `bun scripts/check-migrations.ts --apply`. Adds made-up clients with keys made at run time,
// serves one key set from a local HTTP server, and removes the clients again.
//
//   FHIRAPI_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/api/auth/token.db
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import { makeTestKey, signAssertion, type TestKey } from "./testKeys";

const url = process.env.FHIRAPI_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const BASE = "http://localhost:3999/api/fhir";
const TOKEN_URL = `${BASE}/auth/token`;
const MISSION = "5e0d0e5e-0000-4000-8000-00000000000b";
const ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";

describe.skipIf(!url)("FHIR API token route on a scratch database", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let guard: typeof import("../guard");
  let handlers: typeof import("../handlers");
  let token: typeof import("./token");
  let jwks: typeof import("./jwks");
  let discovery: typeof import("./discovery");
  const clients: string[] = [];
  // The clock the route sees (ms); tests move it.
  let clock = Date.now();
  const nowS = () => Math.floor(clock / 1000);

  // A local host for one client's key set.
  let server: http.Server;
  let jwksUrl = "";
  let served: TestKey[] = [];
  let jwksHits = 0;

  const ec = makeTestKey("ES384");
  const rsa = makeTestKey("RS384");

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 3 });
    db = drizzle(pool, { schema });
    const existing = await db.select({ id: schema.fhirApiClients.id }).from(schema.fhirApiClients).limit(1);
    if (existing.length) throw new Error("An API client exists in this database; use a scratch database");
    guard = await import("../guard");
    handlers = await import("../handlers");
    token = await import("./token");
    jwks = await import("./jwks");
    discovery = await import("./discovery");
    jwks.clearKeySetCache();
    server = http.createServer((_req, res) => {
      jwksHits++;
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "max-age=300" });
      res.end(JSON.stringify({ keys: served.map((k) => k.publicJwk) }));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    jwksUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/jwks.json`;
  });

  afterAll(async () => {
    if (clients.length) await db.delete(schema.fhirApiClients).where(inArray(schema.fhirApiClients.id, clients));
    await pool.end();
    await new Promise<void>((r) => server.close(() => r()));
  });

  async function newClient(over: Partial<schema.NewFhirApiClientRow> = {}): Promise<string> {
    const [row] = await db
      .insert(schema.fhirApiClients)
      .values({
        name: "Zz made-up token client",
        jwks: { keys: [ec.publicJwk, rsa.publicJwk] },
        resourceTypes: ["Patient", "Condition", "Observation"],
        patientScope: "missions",
        missionIds: [MISSION],
        ...over,
      })
      .returning({ id: schema.fhirApiClients.id });
    clients.push(row.id);
    return row.id;
  }

  function dispatch(body: Record<string, string> | string, contentType = "application/x-www-form-urlencoded") {
    const text = typeof body === "string" ? body : new URLSearchParams(body).toString();
    const request = new Request(TOKEN_URL, { method: "POST", headers: { "content-type": contentType }, body: text });
    return handlers.dispatchApiRequest(request, ["auth", "token"], {
      handlers: {
        token: token.createTokenHandler(() => ({
          db,
          urlKeys: (u, o) => jwks.keysFromUrl(u, { ...o, now: () => clock, nodeEnv: "test" }),
        })),
        discovery: discovery.discoveryHandler,
      },
      isOn: () => guard.apiIsOn(db),
      fhirBase: BASE,
      now: () => new Date(clock),
    });
  }

  const form = (assertion: string, scope = "system/Patient.rs") => ({
    grant_type: "client_credentials",
    scope,
    client_assertion_type: ASSERTION_TYPE,
    client_assertion: assertion,
  });
  const assertFor = (key: TestKey, clientId: string, o: Partial<Parameters<typeof signAssertion>[1]> = {}) =>
    signAssertion(key, { clientId, tokenUrl: TOKEN_URL, now: nowS(), ...o });

  async function usage(clientId: string) {
    const rows = await db.select().from(schema.fhirApiUsage).where(eq(schema.fhirApiUsage.clientId, clientId));
    return rows.filter((r) => r.interaction === "token").reduce(
      (acc, r) => {
        acc.requests += r.requests;
        for (const [k, v] of Object.entries(r.refused)) acc.refused[k] = (acc.refused[k] ?? 0) + v;
        return acc;
      },
      { requests: 0, refused: {} as Record<string, number> },
    );
  }

  test("a signed assertion gets a 5-minute token, stored hashed, that the guard accepts", async () => {
    clock = Date.now();
    const id = await newClient();
    const scope = "system/Patient.rs system/Condition.read system/Encounter.rs system/Observation.rs?category=laboratory";
    const res = await dispatch(form(assertFor(ec, id), scope));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["access_token", "expires_in", "scope", "token_type"]);
    expect(body.token_type).toBe("bearer");
    expect(body.expires_in).toBe(300);
    // Encounter isn't the client's; the ?category scope is dropped, never widened (RD16).
    expect(body.scope).toBe("system/Patient.rs system/Condition.read");

    const rows = await db.select().from(schema.fhirApiTokens).where(eq(schema.fhirApiTokens.clientId, id));
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(guard.hashToken(body.access_token));
    expect(rows[0].tokenHash).not.toContain(body.access_token);
    expect(Math.round((rows[0].expiresAt.getTime() - clock) / 1000)).toBe(300);
    const [c] = await db.select().from(schema.fhirApiClients).where(eq(schema.fhirApiClients.id, id));
    expect(c.lastTokenAt?.getTime()).toBe(clock);
    expect(c.lastUsedAt?.getTime()).toBe(clock);
    expect(await usage(id)).toEqual({ requests: 1, refused: {} });

    const req = new Request(`${BASE}/Patient`, { headers: { authorization: `Bearer ${body.access_token}` } });
    const ok = await guard.requireApiClient(req, "search", "Patient", { db, now: () => new Date(clock) });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.ctx.filter).toEqual({ missionIds: [MISSION] });
    expect((await guard.requireApiClient(req, "read", "Condition", { db, now: () => new Date(clock) })).ok).toBe(true);
    const obs = await guard.requireApiClient(req, "search", "Observation", { db, now: () => new Date(clock) });
    expect(obs.ok ? 0 : obs.response.status).toBe(403);
    // Five minutes later the token is dead.
    const late = await guard.requireApiClient(req, "read", "Patient", { db, now: () => new Date(clock + 301_000) });
    expect(late.ok ? 0 : late.response.status).toBe(401);

    // RS384 works too, with v2 and wildcard words.
    const res2 = await dispatch(form(assertFor(rsa, id), "system/*.rs"));
    expect(res2.status).toBe(200);
    expect((await res2.json()).scope).toBe("system/Patient.rs system/Condition.rs system/Observation.rs");
  });

  test("refusals: replay, aud, exp, alg, kid, jku, form; each counted for the known client", async () => {
    clock = Date.now();
    const id = await newClient();
    const expectInvalidClient = async (assertion: string, phrase: string) => {
      const res = await dispatch(form(assertion));
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe("invalid_client");
      expect(body.error_description).toContain(phrase);
      expect(JSON.stringify(body)).not.toContain(String(ec.publicJwk.x));
    };
    const once = assertFor(ec, id);
    expect((await dispatch(form(once))).status).toBe(200);
    await expectInvalidClient(once, "already used");
    await expectInvalidClient(assertFor(ec, id, { claims: { aud: "https://elsewhere.example.test/token" } }), TOKEN_URL);
    await expectInvalidClient(assertFor(ec, id, { now: nowS() - 600 }), "check the clock");
    await expectInvalidClient(assertFor(ec, id, { lifetimeS: 900 }), "check the clock");
    await expectInvalidClient(assertFor(makeTestKey("RS256"), id), "RS384 or ES384");
    await expectInvalidClient(assertFor(makeTestKey("ES384"), id), "kid");
    await expectInvalidClient(assertFor(ec, id, { header: { jku: jwksUrl } }), "jku");
    await expectInvalidClient(assertFor(ec, randomUUID()), "Unknown or revoked");
    // RS256 and an unknown client fail before the client is known, so they aren't counted.
    expect(await usage(id)).toEqual({ requests: 7, refused: { auth: 6 } });

    const bad = async (body: Record<string, string> | string, status: number, error: string, type?: string) => {
      const res = await dispatch(body, type);
      expect([status, (await res.json()).error]).toEqual([status, error]);
    };
    await bad({ ...form(assertFor(ec, id)), grant_type: "authorization_code" }, 400, "unsupported_grant_type");
    await bad({ ...form(assertFor(ec, id)), client_assertion_type: "urn:other" }, 401, "invalid_client");
    await bad({ ...form(assertFor(ec, id)), client_assertion: "" }, 401, "invalid_client");
    await bad(JSON.stringify(form(assertFor(ec, id))), 400, "invalid_request", "application/json");
    await bad(`${new URLSearchParams(form(assertFor(ec, id)))}&scope=system/Patient.rs`, 400, "invalid_request");
    await bad(form(assertFor(ec, id), "system/Encounter.rs system/Patient.write user/Patient.rs"), 400, "invalid_scope");
    await bad(form(assertFor(ec, id), ""), 400, "invalid_scope");
  });

  test("key set URL: fetched under the address rules, cached, refetched once for a rotated key", async () => {
    clock = Date.now();
    jwks.clearKeySetCache();
    jwksHits = 0;
    const oldKey = makeTestKey("ES384");
    served = [oldKey];
    const id = await newClient({ jwks: null, jwksUrl });
    expect((await dispatch(form(assertFor(oldKey, id, { header: { jku: jwksUrl } })))).status).toBe(200);
    expect((await dispatch(form(assertFor(oldKey, id)))).status).toBe(200);
    expect(jwksHits).toBe(1);
    // The client rotates: the hosted set now has a new key; the cached copy doesn't.
    const newKey = makeTestKey("RS384");
    served = [newKey];
    clock += 11_000;
    expect((await dispatch(form(assertFor(newKey, id)))).status).toBe(200);
    expect(jwksHits).toBe(2);
    // The old key is gone from the set: refused (the set was just fetched; no second fetch).
    const res = await dispatch(form(assertFor(oldKey, id)));
    expect([res.status, (await res.json()).error]).toEqual([401, "invalid_client"]);
    expect(jwksHits).toBe(2);
    // A host that can't be reached: invalid_client, "couldn't fetch".
    const gone = await newClient({ jwks: null, jwksUrl: "http://127.0.0.1:9/jwks.json" });
    const r2 = await dispatch(form(assertFor(oldKey, gone)));
    expect(r2.status).toBe(401);
    expect((await r2.json()).error_description).toContain("Couldn't fetch");
  });

  test("30 tokens a minute per client: the 31st is 429 with Retry-After, then free again", async () => {
    clock = Date.now();
    const id = await newClient();
    const other = await newClient();
    for (let i = 0; i < 30; i++) {
      clock += 100;
      expect((await dispatch(form(assertFor(ec, id)))).status).toBe(200);
    }
    const res = await dispatch(form(assertFor(ec, id)));
    expect(res.status).toBe(429);
    const retry = Number(res.headers.get("retry-after"));
    expect(retry).toBeGreaterThanOrEqual(1);
    expect(retry).toBeLessThanOrEqual(60);
    // An extension code (P7-RATE-ERR), with a description saying what to do.
    const answer = (await res.json()) as { error: string; error_description?: string };
    expect(answer.error).toBe("rate_limited");
    expect(answer.error_description).toContain("More than 30 token requests in a minute");
    expect((await usage(id)).refused).toEqual({ rate: 1 });
    // Another client's budget is its own.
    expect((await dispatch(form(assertFor(ec, other)))).status).toBe(200);
    clock += retry * 1000;
    expect((await dispatch(form(assertFor(ec, id)))).status).toBe(200);
  });

  test("old usage rows go on sign-in requests too, at most once a minute per process", async () => {
    clock = Date.now();
    const usageMod = await import("../usage");
    const { USAGE_KEEP_DAYS } = await import("../constants");
    const id = await newClient();
    const oldHour = (ms: number) => {
      const d = new Date(ms - (USAGE_KEEP_DAYS + 5) * 24 * 60 * 60 * 1000);
      d.setUTCMinutes(0, 0, 0);
      return d;
    };
    const putOld = async (hour: Date) => {
      await db.insert(schema.fhirApiUsage).values({ clientId: id, hour, interaction: "read", resourceType: "Patient", requests: 1 });
    };
    const oldRows = async () =>
      (await db.select().from(schema.fhirApiUsage).where(eq(schema.fhirApiUsage.clientId, id))).filter((r) => r.interaction === "read").length;

    usageMod.resetUsageSweepThrottle();
    await putOld(oldHour(clock));
    expect(await oldRows()).toBe(1);
    // Any token request runs it, even one refused before the client is known.
    expect((await dispatch({ grant_type: "password" })).status).toBe(400);
    expect(await oldRows()).toBe(0);
    // Within the minute: not again.
    await putOld(oldHour(clock - 3_600_000));
    clock += 10_000;
    expect((await dispatch(form(assertFor(ec, id)))).status).toBe(200);
    expect(await oldRows()).toBe(1);
    clock += 61_000;
    expect((await dispatch(form(assertFor(ec, id)))).status).toBe(200);
    expect(await oldRows()).toBe(0);
    // Recent counts stay.
    expect((await usage(id)).requests).toBe(2);
  });

  test("expired tokens and used assertions are pruned; a jti may come back once its assertion is dead", async () => {
    clock = Date.now();
    const id = await newClient();
    const jti = `made-up-${randomUUID()}`;
    expect((await dispatch(form(assertFor(ec, id, { jti })))).status).toBe(200);
    const count = async (table: string) =>
      Number(((await db.execute(sql.raw(`SELECT count(*)::int AS n FROM ${table} WHERE client_id = '${id}'`))).rows[0] as { n: number }).n);
    expect(await count("fhir_api_tokens")).toBe(1);
    expect(await count("fhir_api_assertions")).toBe(1);
    // Ten minutes on: the token and the assertion are past their time.
    clock += 10 * 60_000;
    expect((await dispatch(form(assertFor(ec, id, { jti })))).status).toBe(200);
    expect(await count("fhir_api_tokens")).toBe(1);
    expect(await count("fhir_api_assertions")).toBe(1);
  });

  test("revoked: the next token request and the live token are refused; with no client left, 404", async () => {
    clock = Date.now();
    // Revoke every other client from earlier tests first, so this one is the last.
    await db.update(schema.fhirApiClients).set({ revokedAt: new Date() }).where(inArray(schema.fhirApiClients.id, clients));
    const id = await newClient();
    const res = await dispatch(form(assertFor(ec, id)));
    const live = (await res.json()).access_token as string;
    const discoveryRes = await handlers.dispatchApiRequest(new Request(`${BASE}/.well-known/smart-configuration`), [".well-known", "smart-configuration"], {
      handlers: { discovery: discovery.discoveryHandler },
      isOn: () => guard.apiIsOn(db),
      fhirBase: BASE,
    });
    expect((await discoveryRes.json()).token_endpoint).toBe(TOKEN_URL);

    const other = await newClient();
    await db.update(schema.fhirApiClients).set({ revokedAt: new Date() }).where(eq(schema.fhirApiClients.id, id));
    const again = await dispatch(form(assertFor(ec, id)));
    expect([again.status, (await again.json()).error]).toEqual([401, "invalid_client"]);
    const req = new Request(`${BASE}/Patient`, { headers: { authorization: `Bearer ${live}` } });
    const g = await guard.requireApiClient(req, "read", "Patient", { db });
    expect(g.ok ? 0 : g.response.status).toBe(401);

    await db.update(schema.fhirApiClients).set({ revokedAt: new Date() }).where(eq(schema.fhirApiClients.id, other));
    expect((await dispatch(form(assertFor(ec, other)))).status).toBe(404);
  });
});
