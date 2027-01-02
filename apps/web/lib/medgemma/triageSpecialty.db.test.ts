// apps/web/lib/medgemma/triageSpecialty.db.test.ts
// The triage specialty batch against a real database and a stand-in model server (a local HTTP
// server speaking the OpenAI-style API): who a batch takes, the thin form with no call, what the
// prompt carries, the unsure number kept but the list forced, a no-answer tried once more, a
// changed form hiding the old suggestion, and a pick marking it taken or changed.
// Runs only with MEDGEMMA_TEST_DATABASE_URL pointing at a migrated, seeded scratch database;
// it adds patients (removed at the end) and empties medgemma_suggestions and medgemma_settings.
//
//   MEDGEMMA_TEST_DATABASE_URL=postgres://... bun test lib/medgemma/triageSpecialty.db.test.ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.MEDGEMMA_TEST_DATABASE_URL;

describe.skipIf(!url)("triage specialty suggestions (database)", () => {
  let pool: import("pg").Pool;
  let ts: typeof import("./triageSpecialty");
  let runner: typeof import("./runner");
  let server: ReturnType<typeof Bun.serve>;
  const seen: { system: string; user: string; schema: any }[] = [];
  const saved: Record<string, string | undefined> = {};
  const ENV = ["DATABASE_URL", "MEDGEMMA_URL", "MEDGEMMA_API_KEY", "MEDGEMMA_MODEL"];
  const ids: Record<string, string> = {};
  let userId = "";

  // The stand-in model: the first name of the forced list, with a confidence the complaint asks for.
  function answer(user: string, schema: any): string {
    // The "look first" flag's schema: flagged when the form says DANGER.
    if (schema?.properties?.flag) return JSON.stringify({ flag: user.includes("DANGER") });
    const list: string[] = schema.properties.specialties.items.enum;
    if (user.includes("EMPTYANSWER")) return "";
    if (user.includes("OFFLIST")) return JSON.stringify({ specialties: ["Neurology"], reason: "x", confidence: 95 });
    const confidence = user.includes("UNSURE") ? 70 : 95;
    return JSON.stringify({ specialties: [list[0], list[1]], reason: "a short reason from the stand-in model here", confidence });
  }

  async function addPatient(key: string, cols: Record<string, unknown>) {
    const names = Object.keys(cols);
    const r = await pool.query(
      `insert into patients (first_name, last_name, ${names.join(", ")}) values ('Zaynab', 'Testname-${key}', ${names.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
      Object.values(cols),
    );
    ids[key] = r.rows[0].id;
  }
  const rowsOf = async (key: string) =>
    (await pool.query("select * from medgemma_suggestions where patient_id = $1 order by made_at", [ids[key]])).rows;
  const deadline = () => new Date(Date.now() + 600_000);
  const conn = () => ({ url: `http://127.0.0.1:${server.port}`, apiKey: null, model: null });

  beforeAll(async () => {
    for (const k of ENV) saved[k] = process.env[k];
    server = Bun.serve({
      port: 0,
      async fetch(req) {
        const body = (await req.json()) as any;
        const system = body.messages[0].content;
        const user = body.messages[1].content;
        const schema = body.response_format?.json_schema?.schema;
        seen.push({ system, user, schema });
        return Response.json({ model: "stand-in", choices: [{ message: { content: answer(user, schema) }, finish_reason: "stop" }] });
      },
    });
    process.env.DATABASE_URL = url;
    process.env.MEDGEMMA_URL = `http://127.0.0.1:${server.port}`;
    delete process.env.MEDGEMMA_API_KEY;
    delete process.env.MEDGEMMA_MODEL;
    ts = await import("./triageSpecialty");
    runner = await import("./runner");
    const { getPool } = await import("@/db/connection");
    pool = getPool();
    await pool.query("delete from medgemma_suggestions");
    await pool.query("delete from medgemma_settings");
    // Nothing else waits: the seeded patients get their suggestions first, then ours.
    await runner.runTriageBatch(conn(), { runsOn: "own_machine" }, deadline());
    userId = (await pool.query("select user_id from admins limit 1")).rows[0].user_id;
    const old = "2000-01-01T00:00:00Z";
    await addPatient("plain", { chief_complaint: "عندي سكري من عشر سنين وخلص الدوا من أسبوع والسكر عالي", dob: "1968-03-01", gender: "Female", phone: JSON.stringify({ countryCode: "+970", phoneNumber: "599000111" }), created_at: old });
    await addPatient("thin", { chief_complaint: "تعبان من فترة", created_at: old });
    await addPatient("unsure", { chief_complaint: "UNSURE knee pain when walking up stairs for two months now", created_at: old });
    await addPatient("empty", { chief_complaint: "EMPTYANSWER pain in the chest and arm since this morning", created_at: old });
    await addPatient("offlist", { chief_complaint: "OFFLIST strong headaches every morning with blurred vision lately", created_at: old });
    await addPatient("closed", { chief_complaint: "a long complaint that would be enough words to suggest", status: "Post-Op / Discharged", created_at: old });
  });

  afterAll(async () => {
    server?.stop(true);
    if (pool) {
      await pool.query("delete from patients where id = any($1::uuid[])", [Object.values(ids)]);
      await pool.query("delete from medgemma_suggestions");
      await pool.query("delete from medgemma_settings");
      const { getPool } = await import("@/db/connection");
      await getPool().end();
    }
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  test("a batch: suggestions from the list, a thin form with no call, the unsure number kept, done patients left out", async () => {
    seen.length = 0;
    const r = await runner.runTriageBatch(conn(), { runsOn: "own_machine" }, deadline());
    expect(r.count).toBe(5);
    const list = await ts.triageSpecialtyList();
    const plain = (await rowsOf("plain"))[0];
    expect(plain.state).toBe("suggested");
    expect(plain.suggestions).toEqual(list.slice(0, 2));
    expect(plain.confidence).toBe(95);
    expect(plain.source).toBe("batch");
    expect(plain.model).toBe("stand-in");
    expect(plain.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect((await rowsOf("thin"))[0]).toMatchObject({ state: "needs_person", why: "too_thin" });
    expect(seen.some((s) => s.user.includes("تعبان من فترة"))).toBe(false);
    expect((await rowsOf("unsure"))[0].confidence).toBe(70);
    expect((await rowsOf("empty"))[0]).toMatchObject({ state: "no_answer", why: "empty", attempts: 1 });
    expect((await rowsOf("offlist"))[0]).toMatchObject({ state: "needs_person", why: "not_sure" });
    expect(await rowsOf("closed")).toEqual([]);
  });

  test("the prompt: the list forced in the schema, the form as typed, no name or phone", () => {
    const one = seen.find((s) => s.user.includes("خلص الدوا"))!;
    expect(one.user).toContain("Patient: age ");
    expect(one.user).toContain("sex female");
    expect(one.user).not.toMatch(/Zaynab|Testname|599000111/);
    expect(one.schema.properties.specialties.items.enum.length).toBeGreaterThan(0);
    expect(one.system).toContain("Specialties (choose only from this list):");
  });

  test("the next batch: nothing again for unchanged forms; a no-answer gets one more try, then is left", async () => {
    seen.length = 0;
    await runner.runTriageBatch(conn(), { runsOn: "own_machine" }, deadline());
    expect(seen.map((s) => s.user).filter((u) => u.includes("EMPTYANSWER"))).toHaveLength(1);
    expect(seen.length).toBe(1);
    expect((await rowsOf("empty")).map((r) => r.attempts)).toEqual([1, 2]);
    seen.length = 0;
    await runner.runTriageBatch(conn(), { runsOn: "own_machine" }, deadline());
    expect(seen.length).toBe(0);
  });

  test("the cell's view, and a changed form hides the old suggestion; the next one marks it ignored", async () => {
    const [v] = await ts.viewsFor([ids.unsure]);
    expect(v).toMatchObject({ state: "suggested", unsure: true });
    const [plain] = await ts.viewsFor([ids.plain]);
    expect(plain).toMatchObject({ state: "suggested", unsure: false });
    await pool.query("update patients set chief_complaint = chief_complaint || ' and now it is worse at night' where id = $1", [ids.unsure]);
    expect((await ts.viewsFor([ids.unsure]))[0]).toEqual({ patientId: ids.unsure, state: "none" });
    await runner.runTriageBatch(conn(), { runsOn: "own_machine" }, deadline());
    const rows = await rowsOf("unsure");
    expect(rows.map((r) => r.outcome)).toEqual(["ignored", null]);
    expect((await ts.viewsFor([ids.unsure]))[0].state).toBe("suggested");
  });

  test("a pick takes the suggestion or changes it, with who and when", async () => {
    const list = await ts.triageSpecialtyList();
    expect(await ts.recordTriagePick(ids.plain, list[1], userId)).toBe("taken");
    const plain = (await rowsOf("plain"))[0];
    expect(plain).toMatchObject({ outcome: "taken", outcome_specialty: list[1], outcome_by: userId });
    expect(await ts.recordTriagePick(ids.plain, list[1], userId)).toBeNull();
    const other = list.find((n) => !list.slice(0, 2).includes(n)) ?? "Something else";
    expect(await ts.recordTriagePick(ids.unsure, other, userId)).toBe("changed");
    expect(await ts.recordTriagePick(ids.thin, list[0], userId)).toBeNull();
  });

  test("a save through either patient route records the pick (the phone's Use goes through PATCH /api/patient/[id])", async () => {
    await pool.query("update medgemma_suggestions set outcome = null, outcome_specialty = null, outcome_by = null, outcome_at = null where patient_id = $1", [ids.plain]);
    const list = await ts.triageSpecialtyList();
    expect(await ts.recordPickAfterSave(ids.plain, [list[0], list[2]], userId)).toBe("taken");
    expect((await rowsOf("plain"))[0]).toMatchObject({ outcome: "taken", outcome_specialty: list[0], outcome_by: userId });
    // Nothing waiting any more: nothing written, no error.
    expect(await ts.recordPickAfterSave(ids.plain, [list[0]], userId)).toBeNull();
  });

  test("the tick: Run now runs a batch once, and the settings say how it went", async () => {
    const { writeRunnerFields, readMedGemmaSettings } = await import("./settings");
    // The "look first" flag has its own test below; here only the suggestion runs.
    await writeRunnerFields({ lookFirstOn: false, runRequestedAt: new Date(), nextRunAt: new Date(Date.now() + 3_600_000) });
    expect(await runner.medgemmaTick()).toBe("ran");
    const s = await readMedGemmaSettings();
    expect(s.runRequestedAt).toBeNull();
    expect(s.runningSince).toBeNull();
    expect(s.lastRunCount).toBe(0);
    expect(s.nextRunAt!.getTime()).toBeGreaterThan(Date.now() + 3_000_000);
    expect(await runner.medgemmaTick()).toBe("not_due");
  });

  describe("the \"look first\" flag", () => {
    let lf: typeof import("./lookFirst");
    const visible = async () => (await import("drizzle-orm")).sql`true`;

    beforeAll(async () => {
      lf = await import("./lookFirst");
      // The seeded patients and those above are read first: only ours are left after.
      await runner.runLookFirstBatch(conn(), { runsOn: "own_machine" }, deadline());
      const old = "2000-01-02T00:00:00Z";
      await addPatient("danger", { chief_complaint: "DANGER chest pain to the left arm with sweating since an hour", dob: "1970-01-01", created_at: old });
      await addPatient("calm", { chief_complaint: "itchy rash on both hands for two weeks now and nothing helps", created_at: old });
      await addPatient("prioritised", { chief_complaint: "DANGER heavy bleeding in pregnancy since this morning at seven months", priority: "Urgent", created_at: old });
    });

    test("a batch reads only patients not triaged yet, and records flagged or not, without a reason", async () => {
      const before = (await pool.query("select priority, status from patients where id = $1", [ids.danger])).rows[0];
      seen.length = 0;
      const r = await runner.runLookFirstBatch(conn(), { runsOn: "own_machine" }, deadline());
      expect(r).toEqual({ count: 2, error: null, unreachable: false, paused: null });
      // The danger-sign prompt and the {flag} schema, the form's text as typed.
      expect(seen.every((s) => s.system.includes("danger signs") && s.system.includes("Mental health:"))).toBe(true);
      expect(seen.every((s) => JSON.stringify(s.schema) === JSON.stringify({ type: "object", properties: { flag: { type: "boolean" } }, required: ["flag"] }))).toBe(true);
      expect(seen.some((s) => s.user.includes("Testname"))).toBe(false);
      const danger = await pool.query("select * from medgemma_suggestions where patient_id = $1 and request = 'look_first'", [ids.danger]);
      expect(danger.rows.map((x) => [x.state, x.reason])).toEqual([["flagged", null]]);
      const calm = await pool.query("select state from medgemma_suggestions where patient_id = $1 and request = 'look_first'", [ids.calm]);
      expect(calm.rows.map((x) => x.state)).toEqual(["not_flagged"]);
      // A patient with a priority is triaged already: not read at all.
      const prio = await pool.query("select 1 from medgemma_suggestions where patient_id = $1 and request = 'look_first'", [ids.prioritised]);
      expect(prio.rows).toEqual([]);
      // Nothing on the patient changed.
      expect((await pool.query("select priority, status from patients where id = $1", [ids.danger])).rows[0]).toEqual(before);
      // A second batch reads nobody again.
      expect((await runner.runLookFirstBatch(conn(), { runsOn: "own_machine" }, deadline())).count).toBe(0);
    });

    test("the mark: flagged and still not triaged, for the current form only", async () => {
      expect(await lf.lookFirstPatientIds(await visible())).toContain(ids.danger);
      expect(await lf.lookFirstPatientIds(await visible())).not.toContain(ids.calm);
      // A changed form hides the mark until the next batch reads it again.
      await pool.query("update patients set chief_complaint = chief_complaint || ' and now worse' where id = $1", [ids.danger]);
      expect(await lf.lookFirstPatientIds(await visible())).not.toContain(ids.danger);
      expect((await runner.runLookFirstBatch(conn(), { runsOn: "own_machine" }, deadline())).count).toBe(1);
      expect(await lf.lookFirstPatientIds(await visible())).toContain(ids.danger);
      // Triage sets a priority: the mark is gone, and the flag never wrote one itself.
      await pool.query("update patients set priority = 'Emergency' where id = $1", [ids.danger]);
      expect(await lf.lookFirstPatientIds(await visible())).not.toContain(ids.danger);
    });

    test("the tick runs the flag first while its switch is on, and none of it while off", async () => {
      const { writeRunnerFields } = await import("./settings");
      await addPatient("late", { chief_complaint: "DANGER a fit just now and he does not wake up properly", created_at: "2000-01-03T00:00:00Z" });
      await writeRunnerFields({ lookFirstOn: false, triageSpecialtyOn: false, runRequestedAt: new Date() });
      expect(await runner.medgemmaTick()).toBe("off");
      await writeRunnerFields({ lookFirstOn: true, triageSpecialtyOn: false, runRequestedAt: new Date() });
      expect(await runner.medgemmaTick()).toBe("ran");
      expect(await lf.lookFirstPatientIds(await visible())).toContain(ids.late);
      // The suggestion was off: no specialty row for it.
      expect((await pool.query("select 1 from medgemma_suggestions where patient_id = $1 and request = 'triage_specialty'", [ids.late])).rows).toEqual([]);
      await writeRunnerFields({ triageSpecialtyOn: true });
    });

    // Builds and the model: the gate before every patient.
    test("a pause before the second patient: one read, the other waits and goes first in the next batch", async () => {
      await addPatient("first", { chief_complaint: "DANGER cannot breathe well since an hour and the lips look blue", created_at: "2000-01-05T00:00:00Z" });
      await addPatient("second", { chief_complaint: "itchy eyes every spring for years and now again this week", created_at: "2000-01-05T00:00:01Z" });
      const pause = { run: false as const, reason: "memory" as const, freeGb: 1.2, pressure: 0, text: "Suggestions paused: server memory is low (1.2 GB free)" };
      let asked = 0;
      const r = await runner.runLookFirstBatch(conn(), { runsOn: "this_server" }, deadline(), undefined, null, async () => (++asked === 1 ? { run: true } : pause));
      expect(r).toEqual({ count: 1, error: null, unreachable: false, paused: pause });
      expect((await pool.query("select 1 from medgemma_suggestions where patient_id = $1", [ids.first])).rows).toHaveLength(1);
      expect((await pool.query("select 1 from medgemma_suggestions where patient_id = $1", [ids.second])).rows).toEqual([]);
      seen.length = 0;
      const next = await runner.runLookFirstBatch(conn(), { runsOn: "this_server" }, deadline(), undefined, null, async () => ({ run: true }));
      expect(next.count).toBe(1);
      expect(seen[0].user).toContain("itchy eyes every spring");
    });

    test("a hold pauses the tick before any patient, a minute later it runs once the hold is gone", async () => {
      const { writeRunnerFields, readMedGemmaSettings } = await import("./settings");
      const hold = await import("./holdStore");
      await addPatient("held", { chief_complaint: "DANGER a child with a fit for ten minutes that has not stopped", created_at: "2000-01-06T00:00:00Z" });
      await hold.startHold({ minutes: 10, reason: "test" });
      seen.length = 0;
      await writeRunnerFields({ runRequestedAt: new Date() });
      expect(await runner.medgemmaTick()).toBe("postponed");
      expect(seen).toHaveLength(0);
      const s = await readMedGemmaSettings();
      expect(s.pausedReason).toBe("hold");
      expect(s.lastPostponedDetail).toBe("Suggestions paused while the server updates");
      expect(s.runningSince).toBeNull();
      expect(s.nextRunAt!.getTime()).toBeLessThanOrEqual(Date.now() + 61_000);
      await hold.endHold("test");
      expect((await readMedGemmaSettings()).pausedReason).toBeNull();
      await writeRunnerFields({ nextRunAt: new Date(Date.now() - 1000) });
      expect(await runner.medgemmaTick()).toBe("ran");
      expect(await lf.lookFirstPatientIds(await visible())).toContain(ids.held);
      expect((await readMedGemmaSettings()).pausedReason).toBeNull();
    });
  });

  test("a patient's suggestions go with the patient", async () => {
    await pool.query("delete from patients where id = $1", [ids.thin]);
    expect(await rowsOf("thin")).toEqual([]);
    delete ids.thin;
  });
});
