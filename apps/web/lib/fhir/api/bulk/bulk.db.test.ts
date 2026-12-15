// Bulk export against a real Postgres (Phase 7, P7-C): kick-off, status polls stepping the job,
// the manifest and its files, the `deleted` file of `_since` exports, Group scope, limits,
// revocation mid-export, cancel, sweep and the restore hook. Files go to in-memory storage, so no
// object store is needed. Runs only when FHIRAPI_TEST_DATABASE_URL points at a scratch database
// with no API client, built with `bun scripts/check-migrations.ts --apply` (+ load-codes,
// seed-demo). It adds made-up clients, missions and patients and removes them.
//
//   FHIRAPI_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/api/bulk/bulk.db
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { BulkManifest, DeletedBundle } from "../api";
import type { StepFunction } from "../../jobs/types";
import type { StepRegistry } from "../../jobs/registry";
import { API_RESOURCE_TYPES } from "../types";

const url = process.env.FHIRAPI_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const BASE = "https://fl.example.test/api/fhir";
const ALL_SCOPES = API_RESOURCE_TYPES.map((t) => `system/${t}.rs`).join(" ");
const DAY_MS = 24 * 60 * 60 * 1000;

describe.skipIf(!url)("FHIR API bulk export on a scratch database", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let support: typeof import("../testSupport");
  let handlersMod: typeof import("../handlers");
  let bulk: typeof import("./handlers");
  let stepMod: typeof import("./step");
  let storageMod: typeof import("./storage");
  let sweepMod: typeof import("./sweep");
  let restoreMod: typeof import("./restore");
  let deletions: typeof import("../deletions");
  let mem: ReturnType<typeof import("./storage")["memoryBulkStorage"]>;

  // The clock runs an hour ahead, so rows written by this test are before transactionTime
  // (kick-off minus 10 minutes, RD10).
  let clock = new Date(Date.now() + 60 * 60 * 1000);
  const tick = (ms = 3_000) => {
    clock = new Date(clock.getTime() + ms);
  };

  const clients: string[] = [];
  const patients: string[] = [];
  const missions: string[] = [];
  const madeUpDeletionIds: string[] = [];
  const restoreRows: string[] = [];
  let missionX = "";
  let missionY = "";
  const px: string[] = [];
  let py = "";

  type Handlers = ReturnType<typeof import("./handlers")["createBulkHandlers"]>;
  let fast: Handlers;
  let slow: Handlers;
  let steps: StepRegistry;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 4 });
    db = drizzle(pool, { schema });
    const existing = await db.select({ id: schema.fhirApiClients.id }).from(schema.fhirApiClients).limit(1);
    if (existing.length) throw new Error("An API client exists in this database; use a scratch database");
    support = await import("../testSupport");
    handlersMod = await import("../handlers");
    bulk = await import("./handlers");
    stepMod = await import("./step");
    storageMod = await import("./storage");
    sweepMod = await import("./sweep");
    restoreMod = await import("./restore");
    deletions = await import("../deletions");
    const { databaseSources } = await import("../../export/sources");
    mem = storageMod.memoryBulkStorage("test");

    const stub: StepFunction = async () => {
      throw new Error("not used here");
    };
    steps = {
      exportAll: stub,
      importPlan: stub,
      importApply: stub,
      apiExport: stepMod.createApiExportStep({ db, storage: mem, sources: databaseSources, batchSize: 7 }) as StepFunction,
    };
    const deps = (budgetMs: number) => async () => ({
      db,
      storage: async () => mem,
      steps: async () => steps,
      hooks: {},
      budgetMs,
      sweep: false,
    });
    fast = bulk.createBulkHandlers(deps(60_000));
    slow = bulk.createBulkHandlers(deps(0));

    const [mx] = await db.insert(schema.missions).values({ name: "Zzbulk mission X", country: "Made-up Land" }).returning();
    const [my] = await db.insert(schema.missions).values({ name: "Zzbulk mission Y", country: "Made-up Land" }).returning();
    missionX = mx.id;
    missionY = my.id;
    missions.push(mx.id, my.id);
    for (const first of ["Ada", "Ben"]) px.push(await madeUpPatient(first, missionX));
    py = await madeUpPatient("Cy", missionY);
  });

  afterAll(async () => {
    if (clients.length) {
      const jobs = await db
        .select({ id: schema.fhirJobs.id })
        .from(schema.fhirJobs)
        .where(inArray(schema.fhirJobs.apiClientId, clients));
      const jobIds = jobs.map((j) => j.id);
      await db
        .delete(schema.dataExchangeLog)
        .where(
          or(
            inArray(schema.dataExchangeLog.apiClientId, clients),
            jobIds.length ? inArray(schema.dataExchangeLog.jobId, jobIds) : undefined,
          ),
        );
      if (jobIds.length) await db.delete(schema.fhirJobs).where(inArray(schema.fhirJobs.id, jobIds));
      await db.delete(schema.fhirApiClients).where(inArray(schema.fhirApiClients.id, clients));
    }
    if (restoreRows.length) await db.delete(schema.dataExchangeLog).where(inArray(schema.dataExchangeLog.id, restoreRows));
    if (patients.length) {
      await db.delete(schema.patients).where(inArray(schema.patients.id, patients));
      await db.delete(schema.fhirDeletedResources).where(inArray(schema.fhirDeletedResources.patientId, patients));
    }
    if (missions.length) {
      await db.delete(schema.fhirDeletedResources).where(inArray(schema.fhirDeletedResources.missionId, missions));
      await db.delete(schema.missions).where(inArray(schema.missions.id, missions));
    }
    if (madeUpDeletionIds.length) {
      await db.delete(schema.fhirDeletedResources).where(inArray(schema.fhirDeletedResources.resourceId, madeUpDeletionIds));
    }
    await pool.end();
  });

  // Each test starts with no export running (a failed test must not hold the limits for the next).
  afterEach(async () => {
    if (!clients.length) return;
    await db
      .update(schema.fhirJobs)
      .set({ status: "cancelled" })
      .where(and(inArray(schema.fhirJobs.apiClientId, clients), inArray(schema.fhirJobs.status, ["queued", "running"])));
  });

  /** Polls a running export until it has written a file (still running). */
  async function pollUntilFiles(h: Handlers, token: string, status: string) {
    for (let i = 0; i < 20 && !prefixHasFiles(jobIdOf(status)); i++) {
      tick();
      expect((await call(h, "GET", status, token)).status).toBe(202);
    }
    expect(prefixHasFiles(jobIdOf(status))).toBe(true);
  }

  async function madeUpPatient(firstName: string, missionId: string | null): Promise<string> {
    const [p] = await db
      .insert(schema.patients)
      .values({ firstName, lastName: "Zzbulk Testperson", gender: "Female", diagnosis: "Made-up diagnosis", missionId })
      .returning({ id: schema.patients.id });
    patients.push(p.id);
    await db.insert(schema.patientListItems).values({ patientId: p.id, kind: "problem", text: "Made-up problem" });
    return p.id;
  }

  async function client(over: Partial<schema.NewFhirApiClientRow> = {}, scopes = ALL_SCOPES) {
    const id = await support.insertTestClient(db, over);
    clients.push(id);
    const token = await support.insertTestToken(db, id, scopes, { expiresAt: new Date(clock.getTime() + DAY_MS) });
    return { id, token };
  }

  function call(h: Handlers, method: string, path: string, token: string | null, headers: Record<string, string> = {}) {
    const [pathname, query] = path.split("?");
    const segments = pathname.split("/").map(decodeURIComponent);
    const request = new Request(`http://localhost/api/fhir/${pathname}${query ? `?${query}` : ""}`, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    });
    return handlersMod.dispatchApiRequest(request, segments, {
      handlers: { export: h.export, status: h.status, cancel: h.cancel, file: h.file },
      isOn: async () => true,
      fhirBase: BASE,
      now: () => clock,
    });
  }

  const local = (absolute: string) => absolute.slice(BASE.length + 1);

  async function kickoff(h: Handlers, token: string, path: string, prefer = "respond-async") {
    tick(10);
    return call(h, "GET", path, token, { Prefer: prefer, Accept: "application/fhir+json" });
  }

  async function startOk(h: Handlers, token: string, path: string): Promise<string> {
    const res = await kickoff(h, token, path);
    expect(res.status).toBe(202);
    return local(res.headers.get("content-location")!);
  }

  async function runToDone(h: Handlers, token: string, status: string): Promise<{ manifest: BulkManifest; res: Response; polls: number }> {
    for (let polls = 1; polls <= 400; polls++) {
      tick();
      const res = await call(h, "GET", status, token);
      if (res.status === 200) return { manifest: (await res.json()) as BulkManifest, res, polls };
      expect(res.status).toBe(202);
      expect(res.headers.get("retry-after")).toBe("5");
      expect((res.headers.get("x-progress") ?? "").length).toBeLessThan(100);
    }
    throw new Error("export did not finish");
  }

  async function fileLines(token: string, fileUrl: string): Promise<Array<Record<string, unknown>>> {
    const res = await call(fast, "GET", local(fileUrl), token);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/fhir+ndjson");
    const text = await res.text();
    return text
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  }

  const jobIdOf = (status: string) => status.split("/")[1];
  const prefixHasFiles = (jobId: string) => [...mem.objects.keys()].some((k) => k.startsWith(storageMod.jobPrefix(mem, jobId)));

  test("system export: kick-off, polls step to done, manifest, files parse, gzip, log rows", async () => {
    const c = await client();
    const noPrefer = await call(fast, "GET", "$export", c.token);
    expect(noPrefer.status).toBe(400);

    const kickedAt = new Date(clock.getTime() + 10);
    const status = await startOk(fast, c.token, "$export?_outputFormat=application%2Ffhir%2Bndjson");
    expect(status).toMatch(/^bulk\/[0-9a-f-]{36}$/);
    const { manifest, res } = await runToDone(fast, c.token, status);
    expect(res.headers.get("expires")).toBeTruthy();
    expect(manifest.requiresAccessToken).toBe(true);
    expect(manifest.transactionTime).toBe(new Date(kickedAt.getTime() - 10 * 60 * 1000).toISOString());
    expect(manifest.request).toBe(`${BASE}/$export?_outputFormat=application%2Ffhir%2Bndjson`);
    expect("deleted" in manifest).toBe(false);
    expect(manifest.error).toEqual([]);
    const types = manifest.output.map((o) => o.type);
    for (const t of ["Location", "Patient", "Condition"]) expect(types).toContain(t);

    const [{ n }] = (await db.execute(`SELECT count(*)::int AS n FROM patients`)).rows as Array<{ n: number }>;
    for (const item of manifest.output) {
      const lines = await fileLines(c.token, item.url);
      expect(lines.length).toBe(item.count!);
      for (const l of lines) {
        expect(l.resourceType).toBe(item.type);
        expect(typeof l.id).toBe("string");
        // Each line carries its version, as a read gives it (P7-ETAG).
        const meta = l.meta as { versionId?: string; lastUpdated?: string } | undefined;
        expect([item.type, l.id, typeof meta?.versionId]).toEqual([item.type, l.id, "string"]);
        if (meta?.lastUpdated) expect(meta.versionId).toBe(Date.parse(meta.lastUpdated).toString(36));
      }
      if (item.type === "Patient") expect(lines.length).toBe(n);
    }

    const patientUrl = manifest.output.find((o) => o.type === "Patient")!.url;
    const plain = await (await call(fast, "GET", local(patientUrl), c.token)).text();
    const zipped = await call(fast, "GET", local(patientUrl), c.token, { "Accept-Encoding": "gzip" });
    expect(zipped.headers.get("content-encoding")).toBe("gzip");
    expect(new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await zipped.arrayBuffer())))).toBe(plain);

    const log = await db
      .select()
      .from(schema.dataExchangeLog)
      .where(eq(schema.dataExchangeLog.apiClientId, c.id));
    expect(log.map((r) => `${r.action}:${r.outcome}`).sort()).toEqual(["api_export:started", "api_export:succeeded"]);
    expect(log.find((r) => r.outcome === "succeeded")?.counts?.Patient).toBe(n);

    // The API clients panel lists it (Kyle, 2026-12-15): client name, level, counts; no report,
    // file or step, and an admin can neither step nor cancel it. Past runs leaves it out.
    const service = await import("../../jobs/service");
    const jobId = jobIdOf(status);
    expect((await service.listJobViews(100)).some((j) => j.id === jobId)).toBe(false);
    expect((await service.listJobViews(100, "api_export")).some((j) => j.id === jobId)).toBe(true);
    const listed = await service.listApiExportViews(20);
    expect(listed.more).toBe(false);
    expect(listed.exports.every((j) => j.kind === "api_export")).toBe(true);
    const view = listed.exports.find((j) => j.id === jobId);
    expect(view).toMatchObject({
      kind: "api_export",
      status: "done",
      needsStep: false,
      report: null,
      fileName: null,
      apiExport: { clientName: "Zz made-up API client", level: "system" },
    });
    expect(view!.counts.Patient).toBe(n);
    expect(view!.finishedAt).toBeTruthy();
    expect(JSON.stringify(view)).not.toContain("fhir-api-export");
    await expect(service.stepJobForUser(jobId, { userId: randomUUID(), name: null })).rejects.toMatchObject({ status: 409 });
    await expect(service.cancelJob(jobId, { userId: randomUUID(), name: null })).rejects.toMatchObject({ status: 409 });
  });

  test("only the starting client sees the status, files and DELETE; polls too close get 429", async () => {
    const a = await client();
    const b = await client();
    const status = await startOk(fast, a.token, "$export?_type=Patient");
    expect((await call(fast, "GET", status, b.token)).status).toBe(404);
    expect((await call(fast, "DELETE", status, b.token)).status).toBe(404);
    const { manifest } = await runToDone(fast, a.token, status);
    const fileUrl = local(manifest.output[0].url);
    expect((await call(fast, "GET", fileUrl, b.token)).status).toBe(404);
    expect((await call(fast, "GET", fileUrl, null)).status).toBe(401);
    // Two polls in the same instant.
    const again = await call(fast, "GET", status, a.token);
    expect(again.status).toBe(429);
    expect(again.headers.get("retry-after")).toBe("2");
  });

  test("one running export per client, two per server; DELETE cancels and frees the slot", async () => {
    const a = await client();
    const b = await client();
    const c = await client();
    const sa = await startOk(slow, a.token, "$export");
    const second = await kickoff(slow, a.token, "$export");
    expect(second.status).toBe(429);
    expect(Number(second.headers.get("retry-after"))).toBeGreaterThan(0);
    const sb = await startOk(slow, b.token, "$export");
    const third = await kickoff(slow, c.token, "$export");
    expect(third.status).toBe(429);

    await pollUntilFiles(slow, b.token, sb);
    const cancelled = await call(slow, "DELETE", sb, b.token);
    expect(cancelled.status).toBe(202);
    expect(prefixHasFiles(jobIdOf(sb))).toBe(false);
    tick();
    expect((await call(slow, "GET", sb, b.token)).status).toBe(404);
    const [job] = await db.select().from(schema.fhirJobs).where(eq(schema.fhirJobs.id, jobIdOf(sb)));
    expect(job.status).toBe("cancelled");

    const sc = await startOk(slow, c.token, "$export");
    expect((await call(slow, "DELETE", sa, a.token)).status).toBe(202);
    expect((await call(slow, "DELETE", sc, c.token)).status).toBe(202);
  });

  test("Group export: only that mission's patients; other missions and no Group scope are 404", async () => {
    const scoped = await client({ patientScope: "missions", missionIds: [missionX] });
    const status = await startOk(fast, scoped.token, `Group/${missionX}/$export`);
    const { manifest } = await runToDone(fast, scoped.token, status);
    expect(manifest.output.map((o) => o.type)).not.toContain("Location");
    const pats = await fileLines(scoped.token, manifest.output.find((o) => o.type === "Patient")!.url);
    expect(pats.map((p) => p.id).sort()).toEqual([...px].sort());
    const conds = await fileLines(scoped.token, manifest.output.find((o) => o.type === "Condition")!.url);
    for (const cnd of conds) {
      const ref = (cnd.subject as { reference: string }).reference;
      expect(px.map((id) => `Patient/${id}`)).toContain(ref);
    }

    expect((await kickoff(fast, scoped.token, `Group/${missionY}/$export`)).status).toBe(404);
    expect((await kickoff(fast, scoped.token, `Group/${randomUUID()}/$export`)).status).toBe(404);
    const noGroup = await client(
      { patientScope: "missions", missionIds: [missionX] },
      API_RESOURCE_TYPES.filter((t) => t !== "Group").map((t) => `system/${t}.rs`).join(" "),
    );
    expect((await kickoff(fast, noGroup.token, `Group/${missionX}/$export`)).status).toBe(404);

    // Patient level for a mission-scoped client: its missions only, no Location.
    const ps = await startOk(fast, scoped.token, "Patient/$export?_type=Patient");
    const pm = (await runToDone(fast, scoped.token, ps)).manifest;
    const pl = await fileLines(scoped.token, pm.output[0].url);
    expect(pl.map((p) => p.id).sort()).toEqual([...px].sort());
  });

  test("_since: changed rows only; deletions in scope listed in `deleted`, never also in output", async () => {
    const all = await client();
    const scoped = await client({ patientScope: "missions", missionIds: [missionX] });
    await Bun.sleep(5);
    const since = new Date();
    await Bun.sleep(5);
    // Touch one patient; delete one in each mission (with its records).
    await db.update(schema.patients).set({ updatedAt: new Date() }).where(eq(schema.patients.id, px[0]));
    const gone = await madeUpPatient("Dee", missionX);
    const goneY = await madeUpPatient("Eve", missionY);
    const [goneProblem] = await db
      .select({ id: schema.patientListItems.id })
      .from(schema.patientListItems)
      .where(eq(schema.patientListItems.patientId, gone));
    await deletions.deletePatientRecorded(gone);
    await deletions.deletePatientRecorded(goneY);
    // A deletion record for a patient that is in the output (as after a backup restore).
    await db.insert(schema.fhirDeletedResources).values({
      resourceType: "Patient",
      resourceId: px[0],
      patientId: px[0],
      missionId: missionX,
    });

    const sinceParam = encodeURIComponent(since.toISOString());
    const s1 = await startOk(fast, all.token, `$export?_since=${sinceParam}`);
    const m1 = (await runToDone(fast, all.token, s1)).manifest;
    const out1 = await fileLines(all.token, m1.output.find((o) => o.type === "Patient")!.url);
    expect(out1.map((p) => p.id)).toEqual([px[0]]);
    for (const p of out1) {
      expect(new Date((p.meta as { lastUpdated: string }).lastUpdated).getTime()).toBeGreaterThan(since.getTime());
    }
    expect(m1.deleted).toHaveLength(1);
    expect(m1.deleted![0].type).toBe("Bundle");
    const bundles1 = (await fileLines(all.token, m1.deleted![0].url)) as unknown as DeletedBundle[];
    const urls1 = bundles1.flatMap((b) => {
      expect(b.resourceType).toBe("Bundle");
      expect(b.type).toBe("transaction");
      return b.entry.map((e) => {
        expect(e.request.method).toBe("DELETE");
        return e.request.url;
      });
    });
    expect(urls1).toContain(`Patient/${gone}`);
    expect(urls1).toContain(`Patient/${goneY}`);
    expect(urls1).toContain(`Condition/${goneProblem.id}`);
    expect(urls1).not.toContain(`Patient/${px[0]}`);

    const s2 = await startOk(fast, scoped.token, `Group/${missionX}/$export?_since=${sinceParam}`);
    const m2 = (await runToDone(fast, scoped.token, s2)).manifest;
    const urls2 = ((await fileLines(scoped.token, m2.deleted![0].url)) as unknown as DeletedBundle[]).flatMap((b) =>
      b.entry.map((e) => e.request.url),
    );
    expect(urls2).toContain(`Patient/${gone}`);
    expect(urls2).not.toContain(`Patient/${goneY}`);

    // _type narrows `deleted` too.
    const s3 = await startOk(fast, all.token, `$export?_type=Observation&_since=${sinceParam}`);
    const m3 = (await runToDone(fast, all.token, s3)).manifest;
    if (m3.deleted!.length) {
      const urls3 = ((await fileLines(all.token, m3.deleted![0].url)) as unknown as DeletedBundle[]).flatMap((b) =>
        b.entry.map((e) => e.request.url),
      );
      for (const u of urls3) expect(u.startsWith("Observation/")).toBe(true);
    }
  });

  test("a _since older than the kept deletion records gets an information line", async () => {
    const c = await client();
    const old = new Date(clock.getTime() - 400 * DAY_MS).toISOString();
    const s = await startOk(fast, c.token, `$export?_type=Organization&_since=${encodeURIComponent(old)}`);
    const m = (await runToDone(fast, c.token, s)).manifest;
    expect(m.error).toHaveLength(1);
    const [oo] = await fileLines(c.token, m.error[0].url);
    expect(oo.resourceType).toBe("OperationOutcome");
    expect(JSON.stringify(oo)).toContain("Deletions before");
    expect(m.deleted).toEqual([]);
  });

  test("revoked mid-export: the next poll is 401, the job is cancelled, its files are gone", async () => {
    const c = await client();
    const status = await startOk(slow, c.token, "$export");
    await pollUntilFiles(slow, c.token, status);
    await db.update(schema.fhirApiClients).set({ revokedAt: new Date() }).where(eq(schema.fhirApiClients.id, c.id));
    tick();
    expect((await call(slow, "GET", status, c.token)).status).toBe(401);
    const [job] = await db.select().from(schema.fhirJobs).where(eq(schema.fhirJobs.id, jobIdOf(status)));
    expect(job.status).toBe("cancelled");
    expect(prefixHasFiles(jobIdOf(status))).toBe(false);
  });

  test("a type taken away after the kick-off: its file answers 403", async () => {
    const c = await client();
    const s = await startOk(fast, c.token, "$export?_type=Patient,Condition");
    const m = (await runToDone(fast, c.token, s)).manifest;
    await db
      .update(schema.fhirApiClients)
      .set({ resourceTypes: API_RESOURCE_TYPES.filter((t) => t !== "Condition") })
      .where(eq(schema.fhirApiClients.id, c.id));
    expect((await call(fast, "GET", local(m.output.find((o) => o.type === "Condition")!.url), c.token)).status).toBe(403);
    expect((await call(fast, "GET", local(m.output.find((o) => o.type === "Patient")!.url), c.token)).status).toBe(200);
    // DELETE of a finished export removes its files; then 404.
    expect((await call(fast, "DELETE", s, c.token)).status).toBe(202);
    expect(prefixHasFiles(jobIdOf(s))).toBe(false);
    tick();
    expect((await call(fast, "GET", s, c.token)).status).toBe(404);
  });

  test("bulk off for the client → 403; no storage or no step wired → 501", async () => {
    const off = await client({ bulkAllowed: false });
    expect((await kickoff(fast, off.token, "$export")).status).toBe(403);
    const c = await client();
    const noStorage = bulk.createBulkHandlers(async () => ({
      db,
      storage: async () => null,
      steps: async () => steps,
      hooks: {},
      sweep: false,
    }));
    expect((await kickoff(noStorage, c.token, "$export")).status).toBe(501);
    const noStep = bulk.createBulkHandlers(async () => ({
      db,
      storage: async () => mem,
      steps: async () => ({ ...steps, apiExport: undefined }),
      hooks: {},
      sweep: false,
    }));
    expect((await kickoff(noStep, c.token, "$export")).status).toBe(501);
    expect((await kickoff(fast, c.token, "$export?foo=1")).status).toBe(400);
  });

  test("sweep: files after 24 h, idle exports, old deletion records, leftover folders", async () => {
    const c = await client();
    const done = await startOk(fast, c.token, "$export?_type=Patient");
    await runToDone(fast, c.token, done);
    const doneId = jobIdOf(done);
    await db
      .update(schema.fhirJobs)
      .set({ finishedAt: new Date(clock.getTime() - 25 * 60 * 60 * 1000) })
      .where(eq(schema.fhirJobs.id, doneId));

    const idleClient = await client();
    const idle = await startOk(fast, idleClient.token, "$export?_type=Patient");

    const oldId = `zz-made-up-${randomUUID().slice(0, 8)}`;
    const keptId = `zz-made-up-${randomUUID().slice(0, 8)}`;
    madeUpDeletionIds.push(oldId, keptId);
    await db.insert(schema.fhirDeletedResources).values([
      { resourceType: "Patient", resourceId: oldId, deletedAt: new Date(Date.now() - 400 * DAY_MS) },
      { resourceType: "Patient", resourceId: keptId, deletedAt: new Date(Date.now() - 300 * DAY_MS) },
    ]);

    const orphan = `test/fhir-api-export/${randomUUID()}/x.ndjson`;
    const fresh = `test/fhir-api-export/${randomUUID()}/x.ndjson`;
    mem.objects.set(orphan, { body: "{}\n", at: new Date(clock.getTime() - 2 * DAY_MS) });
    mem.objects.set(fresh, { body: "{}\n", at: clock });

    const later = new Date(clock.getTime() + 61 * 60 * 1000);
    // Usage rows: the sweep uses usage.ts sweepUsage (USAGE_KEEP_DAYS, 90).
    const hourOf = (days: number) => new Date(Math.floor((later.getTime() - days * DAY_MS) / 3_600_000) * 3_600_000);
    await db.insert(schema.fhirApiUsage).values([
      { clientId: c.id, hour: hourOf(100), interaction: "read", resourceType: "Patient", requests: 1, resources: 1, refused: {} },
      { clientId: c.id, hour: hourOf(30), interaction: "read", resourceType: "Patient", requests: 1, resources: 1, refused: {} },
    ]);
    const result = await sweepMod.sweepApiExports(db, mem, later, { orphans: true });
    expect(result.usageRows).toBeGreaterThanOrEqual(1);
    const usageLeft = await db
      .select({ hour: schema.fhirApiUsage.hour })
      .from(schema.fhirApiUsage)
      .where(and(eq(schema.fhirApiUsage.clientId, c.id), eq(schema.fhirApiUsage.interaction, "read")));
    expect(usageLeft.map((r) => r.hour.getTime())).toEqual([hourOf(30).getTime()]);
    expect(result.expired).toBeGreaterThanOrEqual(1);
    expect(result.idle).toBeGreaterThanOrEqual(1);
    expect(result.orphanFolders).toBe(1);
    expect(prefixHasFiles(doneId)).toBe(false);
    expect(mem.objects.has(orphan)).toBe(false);
    expect(mem.objects.has(fresh)).toBe(true);
    mem.objects.delete(fresh);
    const [idleJob] = await db.select().from(schema.fhirJobs).where(eq(schema.fhirJobs.id, jobIdOf(idle)));
    expect(idleJob.status).toBe("cancelled");
    const left = await db
      .select({ id: schema.fhirDeletedResources.resourceId })
      .from(schema.fhirDeletedResources)
      .where(inArray(schema.fhirDeletedResources.resourceId, [oldId, keptId]));
    expect(left.map((r) => r.id)).toEqual([keptId]);
    tick();
    expect((await call(fast, "GET", done, c.token)).status).toBe(404);
  });

  test("restore hook: running exports cancelled, a restore row; a _since before it exports everything", async () => {
    const c = await client();
    const running = await startOk(slow, c.token, "$export");
    await pollUntilFiles(slow, c.token, running);
    const restoreStarted = new Date();
    const n = await restoreMod.beforeRestoreApiExports({ db, storage: mem }, clock);
    expect(n).toBe(1);
    expect(prefixHasFiles(jobIdOf(running))).toBe(false);
    await restoreMod.afterRestoreApiExports(restoreStarted, n, { db, storage: mem }, clock);
    const rows = await db
      .select()
      .from(schema.dataExchangeLog)
      .where(and(eq(schema.dataExchangeLog.action, "restore"), eq(schema.dataExchangeLog.createdAt, restoreStarted)));
    expect(rows).toHaveLength(1);
    restoreRows.push(rows[0].id);
    tick();
    expect((await call(slow, "GET", running, c.token)).status).toBe(404);

    const before = new Date(restoreStarted.getTime() - 60_000).toISOString();
    const s = await startOk(fast, c.token, `$export?_type=Patient&_since=${encodeURIComponent(before)}`);
    const m = (await runToDone(fast, c.token, s)).manifest;
    const [{ n: count }] = (await db.execute(`SELECT count(*)::int AS n FROM patients`)).rows as Array<{ n: number }>;
    expect(m.output[0].count).toBe(count);
    expect(m.deleted).toEqual([]);
    const [oo] = await fileLines(c.token, m.error[0].url);
    expect(JSON.stringify(oo)).toContain("backup restore");
  });
});
