// The FHIR API's guard and catch-all route against a real Postgres (Phase 7, RD3, RD15). Runs only
// when FHIRAPI_TEST_DATABASE_URL points at a scratch database with no API client, built with
// `bun scripts/check-migrations.ts --apply` (+ load-codes, seed-demo). It adds made-up clients
// and removes them.
//
//   FHIRAPI_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/api/guard.db
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";

const url = process.env.FHIRAPI_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const ID = "4f1c2a9e-7d1b-4c55-9e0f-0a1b2c3d4e5f";
const JOB = "0b9f5a3e-1111-4222-8333-944445555666";

describe.skipIf(!url)("FHIR API guard and route on a scratch database", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let guard: typeof import("./guard");
  let support: typeof import("./testSupport");
  let route: typeof import("@/app/api/fhir/[[...path]]/route");
  const clients: string[] = [];

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 3 });
    db = drizzle(pool, { schema });
    const existing = await db.select({ id: schema.fhirApiClients.id }).from(schema.fhirApiClients).limit(1);
    if (existing.length) throw new Error("An API client exists in this database; use a scratch database");
    guard = await import("./guard");
    support = await import("./testSupport");
    route = await import("@/app/api/fhir/[[...path]]/route");
  });

  afterAll(async () => {
    if (clients.length) await db.delete(schema.fhirApiClients).where(inArray(schema.fhirApiClients.id, clients));
    await pool.end();
  });

  const call = (method: string, path: string[], headers: Record<string, string> = {}) =>
    route[method as "GET"](new Request(`http://localhost/api/fhir/${path.join("/")}`, { method, headers }), {
      params: Promise.resolve({ path }),
    });

  const EVERY_PATH: Array<[string, string[]]> = [
    ["GET", ["metadata"]],
    ["GET", [".well-known", "smart-configuration"]],
    ["POST", ["auth", "token"]],
    ["GET", ["Patient", ID]],
    ["GET", ["Patient"]],
    ["GET", ["Group", ID, "$export"]],
    ["GET", ["$export"]],
    ["GET", ["bulk", JOB]],
    ["DELETE", ["bulk", JOB]],
    ["GET", ["bulk", JOB, "Patient.ndjson"]],
    ["GET", ["anything", "else"]],
    ["PUT", ["Patient", ID]],
  ];

  test("no client: every /api/fhir path answers 404", async () => {
    expect(await guard.apiIsOn(db)).toBe(false);
    for (const [method, path] of EVERY_PATH) {
      const res = await call(method, path);
      expect([method, path.join("/"), res.status]).toEqual([method, path.join("/"), 404]);
    }
  });

  test("a client exists: paths answer (every kind wired); revoked again: 404", async () => {
    const id = await support.insertTestClient(db);
    clients.push(id);
    expect(await guard.apiIsOn(db)).toBe(true);
    const metadata = await call("GET", ["metadata"]);
    expect(metadata.status).toBe(200);
    expect((await metadata.json()).resourceType).toBe("CapabilityStatement");
    expect((await call("GET", [".well-known", "smart-configuration"])).status).toBe(200);
    // Every other wired path checks its token or form first: none answers 501 any more.
    for (const [method, path] of EVERY_PATH) {
      const res = await call(method, path);
      expect([method, path.join("/"), res.status === 501]).toEqual([method, path.join("/"), false]);
    }
    expect((await call("GET", ["Patient", ID])).status).toBe(401);
    expect((await call("GET", ["anything", "else"])).status).toBe(404);
    await db.update(schema.fhirApiClients).set({ revokedAt: new Date() }).where(eq(schema.fhirApiClients.id, id));
    expect(await guard.apiIsOn(db)).toBe(false);
    expect((await call("GET", ["metadata"])).status).toBe(404);
  });

  test("requireApiClient: token, revocation, expiry, types, scope filter", async () => {
    const missionId = "5e0d0e5e-0000-4000-8000-00000000000a";
    const id = await support.insertTestClient(db, {
      resourceTypes: ["Patient", "Condition"],
      patientScope: "missions",
      missionIds: [missionId],
    });
    clients.push(id);
    const token = await support.insertTestToken(db, id, "system/Patient.rs system/Condition.r");
    const req = (t?: string) => new Request("http://localhost/api/fhir/Patient", { headers: t ? { authorization: `Bearer ${t}` } : {} });
    const deps = { db };

    const ok = await guard.requireApiClient(req(token), "search", "Patient", deps);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.ctx.client.id).toBe(id);
      expect(ok.ctx.filter).toEqual({ missionIds: [missionId] });
    }
    // Condition: read granted, search not.
    expect((await guard.requireApiClient(req(token), "read", "Condition", deps)).ok).toBe(true);
    const noSearch = await guard.requireApiClient(req(token), "search", "Condition", deps);
    expect(noSearch.ok ? 0 : noSearch.response.status).toBe(403);
    // A type the token never had.
    const other = await guard.requireApiClient(req(token), "read", "Observation", deps);
    expect(other.ok ? 0 : other.response.status).toBe(403);
    // Missing, unknown and expired tokens.
    for (const t of [undefined, "not-a-real-token"]) {
      const r = await guard.requireApiClient(req(t), "read", "Patient", deps);
      expect(r.ok ? 0 : r.response.status).toBe(401);
      if (!r.ok) expect(r.response.headers.get("WWW-Authenticate")).toBe('Bearer error="invalid_token"');
    }
    const expired = await support.insertTestToken(db, id, "system/Patient.rs", { expiresAt: new Date(Date.now() - 1000) });
    const e = await guard.requireApiClient(req(expired), "read", "Patient", deps);
    expect(e.ok ? 0 : e.response.status).toBe(401);
    // The admin narrows the client: the live token loses Condition at once.
    await db.update(schema.fhirApiClients).set({ resourceTypes: ["Patient"] }).where(eq(schema.fhirApiClients.id, id));
    const narrowed = await guard.requireApiClient(req(token), "read", "Condition", deps);
    expect(narrowed.ok ? 0 : narrowed.response.status).toBe(403);
    // Revoked: 401 on the next request.
    await db.update(schema.fhirApiClients).set({ revokedAt: new Date() }).where(eq(schema.fhirApiClients.id, id));
    const revoked = await guard.requireApiClient(req(token), "read", "Patient", deps);
    expect(revoked.ok ? 0 : revoked.response.status).toBe(401);
  });

  test("rate and usage hooks: a refusal is 429 with Retry-After and is counted", async () => {
    const id = await support.insertTestClient(db);
    clients.push(id);
    const token = await support.insertTestToken(db, id, "system/*.rs");
    const counted: unknown[] = [];
    const res = await guard.requireApiClient(
      new Request("http://localhost/api/fhir/Patient", { headers: { authorization: `Bearer ${token}` } }),
      "search",
      "Patient",
      {
        db,
        hooks: {
          rate: async () => ({ retryAfterS: 3 }),
          usage: async (e) => {
            counted.push({ interaction: e.interaction, type: e.resourceType, refused: e.refused });
          },
        },
      },
    );
    expect(res.ok ? 0 : res.response.status).toBe(429);
    if (!res.ok) expect(res.response.headers.get("Retry-After")).toBe("3");
    expect(counted).toEqual([{ interaction: "search", type: "Patient", refused: "rate" }]);
  });
});
