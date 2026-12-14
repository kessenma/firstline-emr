// The admin side of FHIR API clients (admin.ts) against a real Postgres: register with a pasted
// key and with a key set URL, the list with 24-hour usage counts, edit (no-op, narrowing, key
// change), revoke (tokens gone, exports cancelled and their files deleted by the bulk package's
// cancelClientExports, on in-memory storage; log rows) and
// that the API is off again (RD15) once the last client is revoked. Runs only when
// API_ADMIN_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (the seed's admin is
// the actor; it must have no API client yet). Made-up clients, removed again at the end.
//
//   API_ADMIN_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/api/admin.db.test.ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { JobsDb } from "../jobs/runner";
import { JobApiError } from "../jobs/confirm";
import type { ParsedClientRequest } from "./admin";
import { cancelClientExports } from "./bulk/jobs";
import { jobBasePath, memoryBulkStorage } from "./bulk/storage";

const url = process.env.API_ADMIN_TEST_DATABASE_URL;
const SERVER = "https://fl.example.test";

function publicJwk(kid: string) {
  const { publicKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
  return { ...(publicKey.export({ format: "jwk" }) as Record<string, unknown>), kid };
}

describe.skipIf(!url)("API clients, admin side, on a scratch database", () => {
  let pool: Pool;
  let db: JobsDb;
  let admin: typeof import("./admin");
  let guard: typeof import("./guard");
  let missionA: string;
  let missionB: string;
  const actor = { userId: "", name: "" as string | null };
  const clientIds: string[] = [];
  const jobIds: string[] = [];
  const storage = memoryBulkStorage("test");
  let fetched: Array<{ url: string; allow: boolean }> = [];
  let hosted: unknown = null;
  const clock = new Date("2026-12-14T12:30:00Z");
  const ctx = () => ({
    db,
    now: () => clock,
    serverUrl: SERVER,
    fetchKeySet: async (u: string, allow: boolean) => {
      fetched.push({ url: u, allow });
      if (hosted instanceof Error) throw hosted;
      return hosted;
    },
    cancelExports: async (d: JobsDb, clientId: string, now: Date) => {
      await cancelClientExports(d, storage, clientId, now);
    },
  });
  const request = (over: Partial<ParsedClientRequest> = {}): ParsedClientRequest => ({
    ...admin.parseApiClientRequest(
      {
        name: "Zz P7D district reader",
        contact: "Made-up data team",
        jwks: { keys: [publicJwk("k1")] },
        resourceTypes: ["Patient", "Condition", "Observation", "Group"],
        bulkAllowed: true,
        patientScope: "missions",
        missionIds: [missionA],
      },
      { nodeEnv: "production" },
    ),
    ...over,
  });
  const logRows = async (clientId: string) =>
    db
      .select({ action: schema.dataExchangeLog.action, detail: schema.dataExchangeLog.detail, userId: schema.dataExchangeLog.userId, counts: schema.dataExchangeLog.counts })
      .from(schema.dataExchangeLog)
      .where(eq(schema.dataExchangeLog.apiClientId, clientId))
      .orderBy(schema.dataExchangeLog.createdAt);

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 3 });
    db = drizzle(pool, { schema }) as unknown as JobsDb;
    admin = await import("./admin");
    guard = await import("./guard");
    const existing = await db.select({ id: schema.fhirApiClients.id }).from(schema.fhirApiClients).limit(1);
    if (existing.length) throw new Error("the scratch database already has an API client");
    const [u] = await db
      .select({ id: schema.users.id, firstName: schema.users.firstName, lastName: schema.users.lastName })
      .from(schema.users)
      .where(eq(schema.users.email, "amira@demo.firstline.local"))
      .limit(1);
    actor.userId = u.id;
    actor.name = `${u.firstName} ${u.lastName}`;
    const [ma] = await db.insert(schema.missions).values({ name: "Zz P7D mission A", country: "Nowhere" }).returning({ id: schema.missions.id });
    const [mb] = await db.insert(schema.missions).values({ name: "Zz P7D mission B", country: "Nowhere" }).returning({ id: schema.missions.id });
    missionA = ma.id;
    missionB = mb.id;
  });

  afterAll(async () => {
    if (!db) return;
    if (clientIds.length) {
      await db.delete(schema.dataExchangeLog).where(inArray(schema.dataExchangeLog.apiClientId, clientIds));
    }
    if (jobIds.length) await db.delete(schema.fhirJobs).where(inArray(schema.fhirJobs.id, jobIds));
    if (clientIds.length) await db.delete(schema.fhirApiClients).where(inArray(schema.fhirApiClients.id, clientIds));
    if (missionA) await db.delete(schema.missions).where(inArray(schema.missions.id, [missionA, missionB]));
    await pool.end();
  });

  test("register with a pasted key: public members only stored, view and log row", async () => {
    expect(await guard.apiIsOn(db)).toBe(false);
    const v = await admin.createApiClient(actor, request(), ctx());
    clientIds.push(v.id);
    expect(v.state).toBe("active");
    expect(v.keySource).toBe("jwks");
    expect(v.keyIds).toEqual(["k1"]);
    expect(v.keyHint?.length).toBe(8);
    expect(v.patientScope).toBe("missions");
    expect(v.missionIds).toEqual([missionA]);
    expect(v.fhirBaseUrl).toBe(`${SERVER}/api/fhir`);
    expect(v.tokenUrl).toBe(`${SERVER}/api/fhir/auth/token`);
    expect(v.requests24h).toBe(0);
    const [row] = await db.select().from(schema.fhirApiClients).where(eq(schema.fhirApiClients.id, v.id));
    expect(Object.keys(row.jwks!.keys[0]).sort()).toEqual(["crv", "kid", "kty", "x", "y"]);
    expect(row.jwksUrl).toBeNull();
    expect(row.createdById).toBe(actor.userId);
    expect(await logRows(v.id)).toEqual([
      { action: "api_client", detail: "registered", userId: actor.userId, counts: { resourceTypes: 4, missions: 1, allPatients: 0 } },
    ]);
    expect(await guard.apiIsOn(db)).toBe(true);
  });

  test("register refuses a mission that doesn't exist; nothing written", async () => {
    const before = await db.select({ id: schema.fhirApiClients.id }).from(schema.fhirApiClients);
    const err = await admin
      .createApiClient(actor, request({ missionIds: ["00000000-0000-4000-8000-00000000dead"] }), ctx())
      .catch((e) => e);
    expect(err).toBeInstanceOf(JobApiError);
    expect((err as JobApiError).status).toBe(400);
    expect((await db.select({ id: schema.fhirApiClients.id }).from(schema.fhirApiClients)).length).toBe(before.length);
  });

  test("register with a key set URL: fetched once and checked; a bad set or a failed fetch writes nothing", async () => {
    fetched = [];
    hosted = { keys: [publicJwk("hosted-1")] };
    const body = request({
      key: { kind: "url", url: "https://reader.example.org/jwks.json", allowPrivateAddress: false },
      patientScope: "all",
      missionIds: [],
      name: "Zz P7D warehouse",
    });
    const v = await admin.createApiClient(actor, body, ctx());
    clientIds.push(v.id);
    expect(fetched).toEqual([{ url: "https://reader.example.org/jwks.json", allow: false }]);
    expect(v.keySource).toBe("url");
    expect(v.jwksUrl).toBe("https://reader.example.org/jwks.json");
    expect(v.keyIds).toEqual([]);
    expect(v.patientScope).toBe("all");
    expect((await logRows(v.id))[0].counts).toEqual({ resourceTypes: 4, missions: 0, allPatients: 1 });

    const count = async () => (await db.select({ id: schema.fhirApiClients.id }).from(schema.fhirApiClients)).length;
    const n = await count();
    hosted = { keys: [{ ...publicJwk("p"), d: "made-up" }] };
    const bad = await admin.createApiClient(actor, body, ctx()).catch((e) => e);
    expect((bad as JobApiError).status).toBe(400);
    expect((bad as JobApiError).details).toEqual([admin.KEY_MESSAGES.privateKey]);
    hosted = Object.assign(new Error("request: no answer from the server (ECONNREFUSED)"), { name: "RemoteError" });
    const down = await admin.createApiClient(actor, body, ctx()).catch((e) => e);
    expect((down as JobApiError).status).toBe(400);
    expect((down as JobApiError).message).toBe("Couldn't fetch the key set");
    expect(await count()).toBe(n);
  });

  test("list: active first, usage of the last 24 hours only, refused summed", async () => {
    const [first] = clientIds;
    const hour = (h: number) => new Date(Math.floor(clock.getTime() / 3_600_000) * 3_600_000 - h * 3_600_000);
    await db.insert(schema.fhirApiUsage).values([
      { clientId: first, hour: hour(0), interaction: "search", resourceType: "Condition", requests: 5, resources: 40, refused: { scope: 1 } },
      { clientId: first, hour: hour(3), interaction: "read", resourceType: "Patient", requests: 2, resources: 2, refused: { not_found: 1, rate: 2 } },
      { clientId: first, hour: hour(30), interaction: "read", resourceType: "Patient", requests: 100, resources: 100, refused: { rate: 50 } },
    ]);
    const { clients } = await admin.listApiClients(ctx());
    const mine = clients.filter((c) => clientIds.includes(c.id));
    expect(mine.length).toBe(2);
    const v = mine.find((c) => c.id === first)!;
    expect(v.requests24h).toBe(7);
    expect(v.refused24h).toBe(4);
    expect(JSON.stringify(clients)).not.toMatch(/"x":|"y":|"n":/);
  });

  test("edit: nothing changed writes nothing; narrowing types and missions logs 'edited'", async () => {
    const id = clientIds[0];
    const [row] = await db.select().from(schema.fhirApiClients).where(eq(schema.fhirApiClients.id, id));
    const same = { ...request(), key: undefined, name: row.name, contact: row.contact, resourceTypes: row.resourceTypes as never, missionIds: [missionA] };
    await admin.updateApiClient(actor, id, same, ctx());
    expect((await logRows(id)).length).toBe(1);

    const v = await admin.updateApiClient(actor, id, { ...same, resourceTypes: ["Patient", "Group"], missionIds: [missionA, missionB] }, ctx());
    expect(v.resourceTypes).toEqual(["Patient", "Group"]);
    expect(v.missionIds.sort()).toEqual([missionA, missionB].sort());
    expect(v.keyIds).toEqual(["k1"]);
    const rows = await logRows(id);
    expect(rows.map((r) => r.detail)).toEqual(["registered", "edited"]);
  });

  test("edit: a new key replaces the old one and ends live tokens", async () => {
    const id = clientIds[0];
    const { insertTestToken } = await import("./testSupport");
    await insertTestToken(db as never, id, "system/Patient.rs");
    const v = await admin.updateApiClient(
      actor,
      id,
      { ...request(), key: { kind: "jwks", jwks: { keys: [publicJwk("k2") as never, publicJwk("k3") as never] } }, resourceTypes: ["Patient", "Group"], missionIds: [missionA, missionB] },
      ctx(),
    );
    expect(v.keyIds).toEqual(["k2", "k3"]);
    expect(await db.select().from(schema.fhirApiTokens).where(eq(schema.fhirApiTokens.clientId, id))).toEqual([]);
    expect((await logRows(id)).map((r) => r.detail)).toEqual(["registered", "edited", "key_changed"]);
  });

  test("revoke: at once; tokens gone, open exports cancelled, every export's files deleted, logged; can't edit or revoke again", async () => {
    const id = clientIds[0];
    const { insertTestToken } = await import("./testSupport");
    await insertTestToken(db as never, id, "system/Patient.rs");
    const jobs = await db
      .insert(schema.fhirJobs)
      .values([
        { kind: "api_export", status: "running", apiClientId: id },
        { kind: "api_export", status: "done", apiClientId: id },
      ])
      .returning({ id: schema.fhirJobs.id });
    jobIds.push(...jobs.map((j) => j.id));
    for (const j of jobs) await storage.put(jobBasePath(j.id), "Patient.ndjson", "{}\n");
    expect(storage.objects.size).toBe(2);

    const v = await admin.revokeApiClient(actor, id, ctx());
    expect(v.state).toBe("revoked");
    expect(v.revokedAt).toBe(clock.toISOString());
    expect(await db.select().from(schema.fhirApiTokens).where(eq(schema.fhirApiTokens.clientId, id))).toEqual([]);
    const after = await db.select({ id: schema.fhirJobs.id, status: schema.fhirJobs.status }).from(schema.fhirJobs).where(inArray(schema.fhirJobs.id, jobIds));
    expect(after.find((j) => j.id === jobs[0].id)?.status).toBe("cancelled");
    expect(after.find((j) => j.id === jobs[1].id)?.status).toBe("done");
    // The running and the finished export's files are gone at once (not after 24 hours).
    expect(storage.objects.size).toBe(0);
    const marks = await db.select({ options: schema.fhirJobs.options }).from(schema.fhirJobs).where(inArray(schema.fhirJobs.id, jobIds));
    expect(marks.every((m) => typeof (m.options as Record<string, unknown> | null)?.filesDeletedAt === "string")).toBe(true);
    const log = (await logRows(id)).at(-1)!;
    expect(log).toEqual({ action: "api_client", detail: "revoked", userId: actor.userId, counts: { tokens: 1, exportsCancelled: 1 } });
    const [row] = await db.select().from(schema.fhirApiClients).where(eq(schema.fhirApiClients.id, id));
    expect(row.revokedById).toBe(actor.userId);

    expect(((await admin.revokeApiClient(actor, id, ctx()).catch((e) => e)) as JobApiError).status).toBe(409);
    expect(((await admin.updateApiClient(actor, id, request(), ctx()).catch((e) => e)) as JobApiError).status).toBe(409);
    expect(((await admin.revokeApiClient(actor, "00000000-0000-4000-8000-00000000beef", ctx()).catch((e) => e)) as JobApiError).status).toBe(404);
  });

  test("the API is off again once the last client is revoked (RD15); revoked rows stay listed", async () => {
    expect(await guard.apiIsOn(db)).toBe(true);
    await admin.revokeApiClient(actor, clientIds[1], ctx());
    expect(await guard.apiIsOn(db)).toBe(false);
    const { clients } = await admin.listApiClients(ctx());
    const mine = clients.filter((c) => clientIds.includes(c.id));
    expect(mine.map((c) => c.state)).toEqual(["revoked", "revoked"]);
    const left = await db
      .select()
      .from(schema.fhirApiClients)
      .where(and(inArray(schema.fhirApiClients.id, clientIds)));
    expect(left.length).toBe(2);
  });
});
