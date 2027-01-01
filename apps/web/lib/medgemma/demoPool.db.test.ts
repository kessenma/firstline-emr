// apps/web/lib/medgemma/demoPool.db.test.ts
//
// MedGemma's specialty suggestion for patients from "Add demo patients" (Kyle's DP4: surgical
// demo patients get suggestions too, they passed the gate), against a real Postgres and a
// stand-in model: a surgical visitor's patients are taken by the batch with the "surgical
// service" prompt and the orthopedic names, a telehealth visitor's with the telehealth prompt
// and the Telehealth preset's names; each list holds every name the pool's labels use
// (so "Obstetrics and gynecology", the built-in name, not "Women's health"); and the suggestion
// the Specialty cell reads comes back for both.
//
// Runs only when MEDGEMMA_DEMO_POOL_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker). IT RESETS THE WHOLE DATABASE it is pointed at: a throwaway copy only, and one of
// its own. It sets DEMO_MODE for this process only and talks to a model it starts itself.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import type { AddDemoPatientsAnswer } from "@firstline/shared/demo";

const url = process.env.MEDGEMMA_DEMO_POOL_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("MedGemma on demo pool patients, on a scratch database", () => {
  let pool: Pool;
  let model: ReturnType<typeof Bun.serve>;
  const prompts: Array<{ system: string; list: string[] }> = [];
  const demoModeBefore = process.env.DEMO_MODE;
  const reviewerBefore = process.env.DEMO_REVIEWER_PASSWORD;
  const ids: Record<"surgical" | "telehealth", string[]> = { surgical: [], telehealth: [] };
  const drawn: Record<"surgical" | "telehealth", string[]> = { surgical: [], telehealth: [] };

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    process.env.DEMO_REVIEWER_PASSWORD = `medgemma-pool-${Date.now()}`;
    // A stand-in model: picks the first name of the list it is given, and keeps the prompt.
    model = Bun.serve({
      port: 0,
      async fetch(req) {
        const body = (await req.json()) as {
          messages: Array<{ role: string; content: string }>;
          response_format: { json_schema: { schema: { properties: { specialties: { items: { enum: string[] } } } } } };
        };
        const list = body.response_format.json_schema.schema.properties.specialties.items.enum;
        prompts.push({ system: body.messages[0].content, list });
        const content = JSON.stringify({ specialties: [list[0]], reason: "stand-in model", confidence: 95 });
        return Response.json({ model: "stand-in", choices: [{ message: { content }, finish_reason: "stop" }] });
      },
    });
    pool = new Pool({ connectionString: url, max: 3 });
    const reset = await import("@/lib/demo/reset");
    const session = await import("@/lib/demo/session");
    const add = await import("@/lib/demo/addPatients");
    const { writeVisitorSetup } = await import("@/lib/demo/visitorSetup");
    await pool.query("update demo_visitors set left_at = now()");
    await pool.query("update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1");
    expect((await reset.resetDemo()).outcome).toBe("reset");
    let ip = 60;
    for (const kind of ["surgical", "telehealth"] as const) {
      const entry = await session.enterDemo("admin", `198.51.100.${(ip += 1)}`, null);
      if (!entry.ok) throw new Error(entry.error);
      if (kind === "telehealth") expect((await writeVisitorSetup(entry.user.id, "telehealth")).ok).toBe(true);
      const out = await add.addDemoPatients({ userId: entry.user.id, body: { language: "ar" }, deps: await add.defaultAddPatientsDeps() });
      expect(out.status).toBe(200);
      ids[kind] = (out.body as AddDemoPatientsAnswer).patientIds;
      drawn[kind] = (await pool.query("select case_key from demo_pool_draws where patient_id = any($1::uuid[])", [ids[kind]])).rows.map(
        (r: { case_key: string }) => r.case_key,
      );
    }
  });

  afterAll(async () => {
    model?.stop(true);
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    if (reviewerBefore === undefined) delete process.env.DEMO_REVIEWER_PASSWORD;
    else process.env.DEMO_REVIEWER_PASSWORD = reviewerBefore;
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("the batch takes surgical demo patients with the surgical prompt and the names their labels use", async () => {
    const { batchCandidates } = await import("./triageSpecialty");
    const { SURGICAL_POOL, TELEHEALTH_POOL, poolSpecialtyNames } = await import("@/lib/demo/pool/pool");
    for (const kind of ["surgical", "telehealth"] as const) {
      const doc = kind === "surgical" ? SURGICAL_POOL : TELEHEALTH_POOL;
      const candidates = await batchCandidates(50, new Date(), ids[kind]);
      // Every added patient: each has a complaint to read (a too-thin form is taken too, and
      // answered "needs a person" without a call).
      expect(candidates.length).toBe(5);
      for (const c of candidates) {
        expect(c.service).toBe(kind);
        for (const name of doc.specialties) expect(c.list).toContain(name);
        for (const key of drawn[kind]) {
          const labels = doc.patients.find((p) => p.id === key)!.labels;
          for (const name of [labels.expectedSpecialty, ...labels.acceptableSpecialties]) expect(c.list).toContain(name);
        }
      }
      if (kind === "telehealth") {
        // The visitor's narrowed list is exactly the one the pool was measured with.
        expect(candidates[0].list).toEqual(poolSpecialtyNames("telehealth"));
        expect(candidates[0].list).toContain("Obstetrics and gynecology");
        expect(candidates[0].list).not.toContain("Women's health");
      }
    }
  });

  test("the suggestion is made and the Specialty cell reads it, for surgical and telehealth patients alike", async () => {
    const { batchCandidates, suggestFor, viewsFor } = await import("./triageSpecialty");
    const conn = { url: `http://127.0.0.1:${model.port}`, apiKey: null, model: null };
    for (const kind of ["surgical", "telehealth"] as const) {
      const candidates = await batchCandidates(50, new Date(), ids[kind]);
      for (const c of candidates) {
        const r = await suggestFor(c, { conn, runsOn: "test", source: "batch", timeoutMs: 10_000 });
        expect(r.error).toBeNull();
      }
      const views = await viewsFor(ids[kind]);
      expect(views).toHaveLength(5);
      for (const v of views) {
        expect(["suggested", "needs_person"]).toContain(v.state);
      }
      expect(views.filter((v) => v.state === "suggested").length).toBeGreaterThan(0);
    }
    const surgicalPrompts = prompts.filter((p) => p.system.includes("a surgical service"));
    const telehealthPrompts = prompts.filter((p) => p.system.includes("a telehealth service"));
    expect(surgicalPrompts.length).toBeGreaterThan(0);
    expect(telehealthPrompts.length).toBeGreaterThan(0);
  });
});
