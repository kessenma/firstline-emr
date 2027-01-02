// Anesthesia round 2 against a real Postgres (docs/features/anesthesia/round-2/contract.md,
// Tables; Functions and triggers; Backup, export, delete, demo): the eight tables with their
// keys and defaults, the trigger that closes a request when its case is made, what goes with a
// patient, a mission and an account, a backup and a restore, a demo visitor's copy made twice,
// and the demo reset run twice.
//
// The rows here are written with SQL (the routes have their own file, round2.db.test.ts).
//
// Runs only when ANESTHESIA_SCHEMA_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`:
//
//   ANESTHESIA_SCHEMA_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/anesthesia/round2Schema.db.test.ts
//
// IT RESETS THE WHOLE DATABASE it is pointed at, the way a demo server's nightly reset does:
// give it a throwaway copy and nothing else. It sets DEMO_MODE only while the reset runs.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { ROUND2_ENTRY_TABLES } from "@firstline/shared/anesthesia";

const url = process.env.ANESTHESIA_SCHEMA_TEST_DATABASE_URL;
// The backup, the restore and the reset use the app's `db`, which reads DATABASE_URL on first use.
if (url) process.env.DATABASE_URL = url;

const TABLES = [
  "case_infusion_steps",
  "case_handoffs",
  "anesthesia_requests",
  "anesthesia_request_events",
  "mission_anesthesia_settings",
  "anesthesia_list_changes",
  "mission_drug_sheet_rows",
  "mission_drug_sheet_changes",
] as const;

/**
 * Rows a demo server's seed writes in these tables: one handoff on the sample case, one open
 * request with its one line of history, three sample lines of the two lists' history, and
 * the six rows of Amman's drugs sheet with their fourteen lines of history (one per row added,
 * the unit chosen on the two rows that count, four on-site values, two ticks). Nothing else.
 */
const SEEDED: Record<string, number> = {
  case_handoffs: 1,
  anesthesia_requests: 1,
  anesthesia_request_events: 1,
  anesthesia_list_changes: 3,
  mission_drug_sheet_rows: 6,
  mission_drug_sheet_changes: 14,
};

describe.skipIf(!url)("anesthesia round 2 on a scratch database", () => {
  let pool: Pool;
  const madePatients: string[] = [];
  const madeUsers: string[] = [];
  const madeMissions: string[] = [];

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const one = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) => (await q<T>(text, values))[0]!;
  const count = async (table: string, where = "true", values: unknown[] = []) =>
    (await one<{ n: number }>(`select count(*)::int as n from "${table}" where ${where}`, values)).n;
  /** The Postgres error code a statement fails with, or "ok". */
  const codeOf = async (text: string, values: unknown[] = []) => {
    try {
      await pool.query(text, values);
      return "ok";
    } catch (error) {
      return (error as { code?: string }).code ?? String(error);
    }
  };

  /** A copy of one row with some columns changed: every other column as the source has it. */
  const clone = (table: string) =>
    `insert into "${table}" select (jsonb_populate_record(null::"${table}", to_jsonb(src) || $2::jsonb)).* from "${table}" src where src.id = $1`;

  async function newUser(tag: string, over: Record<string, unknown> = {}): Promise<{ id: string; name: string }> {
    const id = randomUUID();
    const sara = await one<{ id: string }>("select id from users where email = 'sara@demo.firstline.local'");
    await pool.query(clone("users"), [
      sara.id,
      JSON.stringify({ id, email: `zz-anes2-${tag}-${id.slice(0, 8)}@demo.firstline.local`, first_name: "Dr Made-up", last_name: tag, ...over }),
    ]);
    if (!over.demo_space) madeUsers.push(id);
    return { id, name: `Dr Made-up ${tag}` };
  }

  async function newPatient(): Promise<string> {
    const p = await one<{ id: string }>(
      "insert into patients (first_name, last_name, gender) values ('Made-up Round Two', 'Zzanes Testperson', 'Female') returning id",
    );
    madePatients.push(p.id);
    return p.id;
  }

  /** A case for a patient: a copy of a seeded case, received now unless said otherwise. */
  async function newCase(patientId: string, by: { id: string; name: string }, over: Record<string, unknown> = {}): Promise<string> {
    const id = randomUUID();
    const seeded = await one<{ id: string }>("select id from surgical_cases where demo_space is null order by created_at, id limit 1");
    const now = new Date().toISOString();
    await pool.query(clone("surgical_cases"), [
      seeded.id,
      JSON.stringify({
        id,
        patient_id: patientId,
        encounter_id: null,
        mission_id: null,
        planned_on: null,
        room: null,
        list_position: null,
        created_by_id: by.id,
        created_by_name: by.name,
        created_at: now,
        received_at: now,
        updated_at: now,
        kind: "operation",
        short_kind: null,
        ...over,
      }),
    ]);
    return id;
  }

  async function newRequest(patientId: string, by: { id: string; name: string }, over: Record<string, unknown> = {}): Promise<string> {
    const row = {
      patient_id: patientId,
      mission_id: null,
      scope_key: "org",
      reason: "nerve_block",
      urgency: "now",
      asked_by_id: by.id,
      asked_by_name: by.name,
      // Asked ten minutes ago, so a case made now comes after it.
      asked_at: new Date(Date.now() - 10 * 60_000).toISOString(),
      ...over,
    };
    const keys = Object.keys(row);
    const made = await one<{ id: string }>(
      `insert into anesthesia_requests (${keys.join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
      Object.values(row),
    );
    return made.id;
  }

  const entryColumns = "id, case_id, patient_id, happened_at, entered_at, author_id, author_name, device_id";
  async function newDrip(caseId: string, patientId: string, by: { id: string; name: string }, over: { replaces?: string } = {}): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `insert into case_infusion_steps (${entryColumns}, infusion_id, step, drug, strength, rate, rate_unit, replaces)
       values ($1, $2, $3, now(), now(), $4, $5, 'device-made-up', $1, 'start', 'Made-up drip', '1 mg/ml', 12.5, 'ml/h', $6)`,
      [id, caseId, patientId, by.id, by.name, over.replaces ?? null],
    );
    return id;
  }
  async function newHandoff(caseId: string, patientId: string, by: { id: string; name: string }, receiver: { id: string; name: string }): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `insert into case_handoffs (${entryColumns}, went_to, went_to_label, went_to_note, receiver_user_id, receiver_name, receiver_role)
       values ($1, $2, $3, now(), now(), $4, $5, 'device-made-up', 'ward', 'Ward B', 'Awake', $6, $7, 'Ward nurse')`,
      [id, caseId, patientId, by.id, by.name, receiver.id, receiver.name],
    );
    return id;
  }

  async function newMission(): Promise<string> {
    const id = randomUUID();
    const seeded = await one<{ id: string }>("select id from missions order by created_at, id limit 1");
    await pool.query(clone("missions"), [seeded.id, JSON.stringify({ id, name: `Made-up mission zz-${id.slice(0, 8)}`, group_chat_thread_id: null })]);
    madeMissions.push(id);
    return id;
  }

  /** Run the demo reset as a demo server does, with DEMO_MODE set only for the call. */
  async function demoReset() {
    const demoBefore = process.env.DEMO_MODE;
    const reviewerBefore = process.env.DEMO_REVIEWER_PASSWORD;
    process.env.DEMO_MODE = "true";
    process.env.DEMO_REVIEWER_PASSWORD = `round2-test-${Date.now()}`;
    try {
      await pool.query("update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1");
      const reset = await import("@/lib/demo/reset");
      return await reset.resetDemo();
    } finally {
      if (demoBefore === undefined) delete process.env.DEMO_MODE;
      else process.env.DEMO_MODE = demoBefore;
      if (reviewerBefore === undefined) delete process.env.DEMO_REVIEWER_PASSWORD;
      else process.env.DEMO_REVIEWER_PASSWORD = reviewerBefore;
    }
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 3 });
  });

  afterAll(async () => {
    if (madePatients.length) await pool.query("delete from patients where id = any($1::uuid[])", [madePatients]);
    await pool.query("delete from mission_anesthesia_settings where scope_key = 'org' and demo_space is null");
    await pool.query("delete from mission_drug_sheet_rows where name like 'Made-up%' and demo_space is null");
    await pool.query("delete from anesthesia_list_changes where row_key like 'made-up%'");
    if (madeMissions.length) await pool.query("delete from missions where id = any($1::uuid[])", [madeMissions]);
    if (madeUsers.length) await pool.query("delete from users where id = any($1::uuid[])", [madeUsers]);
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  // --- The demo reset, first: it leaves the seed as a demo server has it ---

  test("the demo reset twice: the same ids, and what a visitor wrote in the new tables is gone", async () => {
    const ids = async () => {
      const out: Record<string, string[]> = {};
      for (const table of ["patients", "surgical_cases", "case_doses", "case_calls", "mission_case_settings", "patient_media"]) {
        out[table] = (await q<{ id: string }>(`select id::text as id from "${table}" where demo_space is null order by 1`)).map((r) => r.id);
      }
      return out;
    };
    expect(await demoReset()).toMatchObject({ outcome: "reset" });
    const first = await ids();
    expect(first.patients.length).toBeGreaterThan(5);
    expect(first.surgical_cases.length).toBeGreaterThan(0);
    // What the seed writes of round 2 (plan D25: each seed row comes with its screen). With the
    // web record (Phase 8) came one handoff on the sample case and one signed short case; with
    // the request on the web (Phase 9) one open request with its one line of history. No drip
    // and no settings row are seeded (lib/demo/anesthesiaSample.ts, anesthesiaRequestSample.ts).
    // With the lists' editors (Phase 6C) three sample lines of the two lists' history
    // (anesthesiaListHistorySample.ts): one as an admin, two as the mission's lead. With the
    // drugs sheet on the web (Drugs on a mission, DR2) six made-up rows on Amman's sheet and
    // their history (drugSheetSample.ts).
    for (const table of TABLES) expect(`${table}: ${await count(table)}`).toBe(`${table}: ${SEEDED[table] ?? 0}`);
    expect(await count("surgical_cases", "kind <> 'operation' or short_kind is not null")).toBe(1);
    expect(await count("surgical_cases", "kind = 'short' and short_kind = 'line' and status = 'signed' and demo_space is null")).toBe(1);
    // The seed's request: asked for later, open, held by nobody.
    const seededRequestRows = async () =>
      (await q<{ id: string }>(
        `select 'request ' || id::text as id from anesthesia_requests where demo_space is null
         union all select 'line ' || id::text from anesthesia_request_events where demo_space is null order by 1`,
      )).map((r) => r.id);
    expect(await count("anesthesia_requests", "urgency = 'later' and closed_at is null and held_by_id is null and held_by_name is null")).toBe(SEEDED.anesthesia_requests);
    const seededRequest = await seededRequestRows();
    expect(seededRequest).toHaveLength(SEEDED.anesthesia_requests + SEEDED.anesthesia_request_events);
    const seededListLines = async () => (await q<{ line: string }>("select id::text || ' ' || list || ' ' || by_as as line from anesthesia_list_changes where row_key not like 'made-up%' order by at, id")).map((r) => r.line);
    const listLines = await seededListLines();
    expect(listLines.map((l) => l.split(" ").slice(1).join(" "))).toEqual(["drug_list admin", "drug_list anesthesia_lead", "case_templates anesthesia_lead"]);
    expect(listLines).toHaveLength(SEEDED.anesthesia_list_changes);

    // A visitor's rows in every new table, on the seeded clinic.
    const by = { id: (await one<{ id: string }>("select id from users where email = 'sara@demo.firstline.local'")).id, name: "Sara Made-up" };
    const c = await one<{ id: string; patient_id: string }>("select id, patient_id from surgical_cases where demo_space is null order by created_at, id limit 1");
    const mission = await one<{ id: string }>("select id from missions order by created_at, id limit 1");
    const request = await newRequest(c.patient_id, by);
    await pool.query("insert into anesthesia_request_events (request_id, what, by_id, by_name) values ($1, 'asked', $2, $3)", [request, by.id, by.name]);
    await newDrip(c.id, c.patient_id, by);
    await newHandoff(c.id, c.patient_id, by, by);
    await pool.query("insert into mission_anesthesia_settings (mission_id, scope_key, drip_figure) values ($1::uuid, ($1::uuid)::text, true)", [mission.id]);
    const sheet = await one<{ id: string }>(
      "insert into mission_drug_sheet_rows (mission_id, scope_key, name, amount_unit, on_site, amount) values ($1::uuid, ($1::uuid)::text, 'Made-up drug', 'ampoules', 'yes', 20) returning id",
      [mission.id],
    );
    await pool.query("insert into mission_drug_sheet_changes (row_id, mission_id, part, via) values ($1, $2, 'on_site', 'web')", [sheet.id, mission.id]);
    await pool.query("insert into anesthesia_list_changes (list, row_key, change, by_as) values ('drug_list', 'made-up-drug', 'added', 'admin')");
    for (const table of TABLES) expect(`${table}: ${await count(table)}`).toBe(`${table}: ${(SEEDED[table] ?? 0) + 1}`);

    expect(await demoReset()).toMatchObject({ outcome: "reset" });
    for (const table of TABLES) expect(`${table}: ${await count(table)}`).toBe(`${table}: ${SEEDED[table] ?? 0}`);
    // The seed's request is back under its own id, open and untaken; the visitor's is gone.
    expect(await seededRequestRows()).toEqual(seededRequest);
    // The three sample lines of the lists' history are back under their own ids; the visitor's is gone.
    expect(await seededListLines()).toEqual(listLines);
    expect(await count("anesthesia_requests", "urgency = 'later' and closed_at is null and held_by_id is null and held_by_name is null")).toBe(SEEDED.anesthesia_requests);
    expect(await ids()).toEqual(first);
  }, 120_000);

  // --- Tables, keys, defaults ---

  test("every new table has a primary key on id; the triggers are there", async () => {
    const keys = await q<{ t: string; col: string }>(
      `select c.relname as t, a.attname as col
         from pg_index i join pg_class c on c.oid = i.indrelid
         join pg_attribute a on a.attrelid = c.oid and a.attnum = any(i.indkey)
        where i.indisprimary and c.relname = any($1::text[]) order by 1`,
      [[...TABLES]],
    );
    expect(keys.map((k) => `${k.t}.${k.col}`)).toEqual([...TABLES].sort().map((t) => `${t}.id`));
    const triggers = await q<{ k: string }>(
      `select c.relname || ': ' || t.tgname as k from pg_trigger t join pg_class c on c.oid = t.tgrelid
        where not t.tgisinternal and (c.relname = any($1::text[]) or t.tgname = 'anesthesia_request_closed_by_case') order by 1`,
      [[...TABLES]],
    );
    expect(triggers.map((t) => t.k)).toEqual([
      "anesthesia_request_events: space_from_request",
      "anesthesia_requests: space_from_patient",
      "case_handoffs: space_from_patient",
      "case_infusion_steps: space_from_patient",
      "mission_drug_sheet_changes: space_from_sheet_row",
      "surgical_cases: anesthesia_request_closed_by_case",
    ]);
  });

  test("defaults: a case is an operation, a settings row and a sheet row start as the contract says", async () => {
    // Every case that did not say its kind is an operation; the one that says otherwise is the
    // seed's short case, which names its short kind.
    expect(await count("surgical_cases", "kind is distinct from 'operation' and short_kind is null")).toBe(0);
    expect(await count("surgical_cases", "kind is distinct from 'operation'")).toBe(1);
    expect(await count("patient_media", "case_id is not null")).toBe(0);
    expect((await one<{ v: boolean }>("select anesthesia_leads_edit_lists as v from organization_profile limit 1"))?.v ?? false).toBe(false);

    const settings = await one<Record<string, unknown>>("insert into mission_anesthesia_settings (scope_key) values ('org') returning *");
    expect(settings).toMatchObject({ drip_figure: false, list_last_round: true, recovery_round_minutes: 15, destinations: [], sheet_keepers: "lead", mission_id: null, demo_space: null });
    // One row per mission key (and space): a second one is refused, with no space on either.
    expect(await codeOf("insert into mission_anesthesia_settings (scope_key) values ('org')")).toBe("23505");

    const row = await one<Record<string, unknown>>("insert into mission_drug_sheet_rows (scope_key, name) values ('org', 'Made-up sheet drug') returning *");
    expect(row).toMatchObject({ on_site: "not_known", needed: false, source: "team", amount: null, amount_unit: null, needed_amount: null, strength: null });
    // One row per drug and strength: the same name with no strength twice is refused.
    expect(await codeOf("insert into mission_drug_sheet_rows (scope_key, name) values ('org', 'Made-up sheet drug')")).toBe("23505");
    expect(await codeOf("insert into mission_drug_sheet_rows (scope_key, name, strength) values ('org', 'Made-up sheet drug', '1%')")).toBe("ok");
    // A number where the lead wants one, a note otherwise: both are stored as given.
    const both = await one<Record<string, unknown>>(
      `update mission_drug_sheet_rows set amount_unit = 'ampoules', on_site = 'yes', amount = 20.5, amount_note = 'top shelf',
              needed = true, needed_amount = 40, needed_note = 'by Friday' where id = $1
       returning amount::text as amount, needed_amount::text as needed_amount, amount_note, needed_note`,
      [row.id],
    );
    expect(both).toEqual({ amount: "20.50", needed_amount: "40.00", amount_note: "top shelf", needed_note: "by Friday" });
    // A note is at most 40 characters; a count has at most seven digits before the point.
    expect(await codeOf("update mission_drug_sheet_rows set amount_note = repeat('x', 41) where id = $1", [row.id])).toBe("22001");
    expect(await codeOf("update mission_drug_sheet_rows set amount = 12345678 where id = $1", [row.id])).toBe("22003");
  });

  // --- The trigger: a case made for the patient closes their open request ---

  test("a short case closes any open request; an operation only a request for an operation", async () => {
    const asker = await newUser("Asker");
    const maker = await newUser("Maker");

    const blockPatient = await newPatient();
    const block = await newRequest(blockPatient, asker, { reason: "nerve_block" });
    await newCase(blockPatient, maker); // an operation: not what was asked for
    expect(await one("select closed_at, case_id from anesthesia_requests where id = $1", [block])).toEqual({ closed_at: null, case_id: null });
    const short = await newCase(blockPatient, maker, { kind: "short", short_kind: "nerve_block" });
    const closed = await one<Record<string, unknown>>("select closed_at, close_reason, case_id, closed_by_id, closed_by_name, asked_by_name from anesthesia_requests where id = $1", [block]);
    expect(closed).toMatchObject({ close_reason: "case_made", case_id: short, closed_by_id: maker.id, closed_by_name: maker.name, asked_by_name: asker.name });
    expect(closed.closed_at).not.toBeNull();

    const operationPatient = await newPatient();
    const wanted = await newRequest(operationPatient, asker, { reason: "operation", urgency: "later", wanted_on: "2027-01-05" });
    const operation = await newCase(operationPatient, maker);
    expect(await one("select close_reason, case_id from anesthesia_requests where id = $1", [wanted])).toEqual({ close_reason: "case_made", case_id: operation });

    // The trigger wrote the request only: the case it fired for is as it was written.
    expect(await one("select kind, short_kind from surgical_cases where id = $1", [short])).toEqual({ kind: "short", short_kind: "nerve_block" });
  });

  test("an old case put back (a restore, a late upload) closes nothing asked after it was received", async () => {
    const asker = await newUser("Later");
    const patient = await newPatient();
    const request = await newRequest(patient, asker);
    const yesterday = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    await newCase(patient, asker, { kind: "short", short_kind: "line", received_at: yesterday, created_at: yesterday });
    expect(await one("select closed_at from anesthesia_requests where id = $1", [request])).toEqual({ closed_at: null });
  });

  test("one open request per patient; a closed one makes room for the next", async () => {
    const asker = await newUser("Twice");
    const patient = await newPatient();
    const first = await newRequest(patient, asker);
    expect(
      await codeOf("insert into anesthesia_requests (patient_id, scope_key, reason, urgency, asked_by_name) values ($1, 'org', 'line', 'now', 'Dr Made-up Twice')", [patient]),
    ).toBe("23505");
    await pool.query("update anesthesia_requests set closed_at = now(), close_reason = 'withdrawn' where id = $1", [first]);
    await newRequest(patient, asker, { reason: "line" });
    expect(await count("anesthesia_requests", "patient_id = $1", [patient])).toBe(2);
  });

  // --- What goes with what ---

  test("an entry can be replaced once; an account removed leaves the names; a patient deleted takes it all", async () => {
    const author = await newUser("Author");
    const receiver = await newUser("Receiver");
    const patient = await newPatient();
    const c = await newCase(patient, author);
    const drip = await newDrip(c, patient, author);
    await newDrip(c, patient, author, { replaces: drip });
    // A second correction of the same entry is refused, as for every entry table.
    expect(
      await codeOf(
        `insert into case_infusion_steps (${entryColumns}, infusion_id, step, drug, replaces)
         values (gen_random_uuid(), $1, $2, now(), now(), $3, 'Dr Made-up Author', 'device-made-up', $4, 'start', 'Made-up drip', $4)`,
        [c, patient, author.id, drip],
      ),
    ).toBe("23505");
    const handoff = await newHandoff(c, patient, author, receiver);
    const request = await newRequest(patient, author, { held_by_id: receiver.id, held_by_name: receiver.name });
    await pool.query("insert into anesthesia_request_events (request_id, what, by_id, by_name, to_id, to_name) values ($1, 'given_to', $2, $3, $4, $5)", [
      request, author.id, author.name, receiver.id, receiver.name,
    ]);
    await pool.query("insert into patient_media (patient_id, url, content_type, source, case_id) values ($1, 'made-up/paper-1.jpg', 'image/jpeg', 'anesthesia_paper', $2)", [patient, c]);

    // The accounts go: every row stays, with the name it was written with.
    await pool.query("delete from users where id = any($1::uuid[])", [[author.id, receiver.id]]);
    expect(await one("select author_id, author_name from case_infusion_steps where id = $1", [drip])).toEqual({ author_id: null, author_name: author.name });
    expect(await one("select author_id, receiver_user_id, receiver_name from case_handoffs where id = $1", [handoff])).toEqual({
      author_id: null, receiver_user_id: null, receiver_name: receiver.name,
    });
    expect(await one("select asked_by_id, asked_by_name, held_by_id, held_by_name from anesthesia_requests where id = $1", [request])).toEqual({
      asked_by_id: null, asked_by_name: author.name, held_by_id: null, held_by_name: receiver.name,
    });
    expect(await one("select by_id, by_name, to_id, to_name from anesthesia_request_events where request_id = $1", [request])).toEqual({
      by_id: null, by_name: author.name, to_id: null, to_name: receiver.name,
    });

    // The case goes: the paper page keeps its photo, the request its row.
    const otherCase = await newCase(patient, { id: null as never, name: "Dr Made-up Gone" });
    await pool.query("update patient_media set case_id = $2 where patient_id = $1", [patient, otherCase]);
    await pool.query("update anesthesia_requests set case_id = $2 where id = $1", [request, otherCase]);
    await pool.query("delete from surgical_cases where id = $1", [otherCase]);
    expect(await one("select case_id, source from patient_media where patient_id = $1", [patient])).toEqual({ case_id: null, source: "anesthesia_paper" });
    expect(await one("select case_id from anesthesia_requests where id = $1", [request])).toEqual({ case_id: null });

    // The patient goes: entries, requests and their history go too.
    await pool.query("delete from patients where id = $1", [patient]);
    for (const table of [...ROUND2_ENTRY_TABLES, "anesthesia_requests"]) expect(`${table}: ${await count(table, "patient_id = $1", [patient])}`).toBe(`${table}: 0`);
    expect(await count("anesthesia_request_events", "request_id = $1", [request])).toBe(0);
  });

  test("a mission deleted: its settings and its drugs sheet go; a request keeps its row", async () => {
    const asker = await newUser("Mission");
    const mission = await newMission();
    const patient = await newPatient();
    const request = await newRequest(patient, asker, { mission_id: mission, scope_key: mission });
    await pool.query("insert into mission_anesthesia_settings (mission_id, scope_key, recovery_round_minutes, destinations) values ($1::uuid, ($1::uuid)::text, 30, $2::jsonb)", [
      mission, JSON.stringify([{ key: "ward_b", label: "Ward B" }]),
    ]);
    const sheet = await one<{ id: string }>("insert into mission_drug_sheet_rows (mission_id, scope_key, name) values ($1::uuid, ($1::uuid)::text, 'Made-up mission drug') returning id", [mission]);
    await pool.query("insert into mission_drug_sheet_changes (row_id, mission_id, part, after, by_name, via) values ($1, $2, 'row', $3::jsonb, 'Dr Made-up Mission', 'web')", [
      sheet.id, mission, JSON.stringify({ name: "Made-up mission drug" }),
    ]);
    await pool.query("insert into anesthesia_list_changes (list, row_key, change, by_as, mission_id, by_name) values ('drug_list', 'made-up-lead-drug', 'added', 'anesthesia_lead', $1, 'Dr Made-up Mission')", [mission]);

    await pool.query("delete from missions where id = $1", [mission]);
    expect(await count("mission_anesthesia_settings", "scope_key = $1", [mission])).toBe(0);
    expect(await count("mission_drug_sheet_rows", "scope_key = $1", [mission])).toBe(0);
    expect(await count("mission_drug_sheet_changes", "row_id = $1", [sheet.id])).toBe(0);
    expect(await one("select mission_id, scope_key from anesthesia_requests where id = $1", [request])).toEqual({ mission_id: null, scope_key: mission });
    expect(await one("select mission_id, by_name from anesthesia_list_changes where row_key = 'made-up-lead-drug'")).toEqual({ mission_id: null, by_name: "Dr Made-up Mission" });
  });

  // --- Backup and restore ---

  test("a backup holds all eight tables and restores them; one from before this round restores too", async () => {
    const backupGen = await import("@/lib/backup/backupGenerator");
    const restore = await import("@/lib/backup/restoreService");
    const { ANESTHESIA_BACKUP_TABLES, ANESTHESIA_ROUND2_BACKUP_TABLES } = await import("@/lib/backup/tables");

    const author = await newUser("Backup");
    const patient = await newPatient();
    const c = await newCase(patient, author, { kind: "short", short_kind: "line" });
    const drip = await newDrip(c, patient, author);
    const handoff = await newHandoff(c, patient, author, author);
    const request = await newRequest(patient, author, { reason: "other", reason_other: "Made-up reason" });
    const event = (await one<{ id: string }>("insert into anesthesia_request_events (request_id, what, by_id, by_name) values ($1, 'asked', $2, $3) returning id", [request, author.id, author.name])).id;
    const media = (await one<{ id: string }>("insert into patient_media (patient_id, url, content_type, source, case_id) values ($1, 'made-up/paper-2.jpg', 'image/jpeg', 'anesthesia_paper', $2) returning id", [patient, c])).id;
    const sheet = (
      await one<{ id: string }>(
        `insert into mission_drug_sheet_rows (scope_key, name, strength, amount_unit, on_site, amount, amount_note, on_site_by_name, on_site_at, needed, needed_amount, needed_note, needed_by_name, needed_at, note, updated_by_id, updated_by_name)
         values ('org', 'Made-up backup drug', '0.5%', 'vials', 'yes', 12.5, 'fridge', 'Dr Made-up Backup', now(), true, 30, 'next flight', 'Dr Made-up Backup', now(), 'A made-up note', $1, 'Dr Made-up Backup') returning id`,
        [author.id],
      )
    ).id;
    const change = (
      await one<{ id: string }>(
        "insert into mission_drug_sheet_changes (row_id, part, before, after, by_id, by_name, typed_at, via, kept) values ($1, 'on_site', $2::jsonb, $3::jsonb, $4, 'Dr Made-up Backup', now(), 'phone', false) returning id",
        [sheet, JSON.stringify({ onSite: "not_known" }), JSON.stringify({ onSite: "yes", amount: 12.5 }), author.id],
      )
    ).id;
    const listChange = (
      await one<{ id: string }>(
        "insert into anesthesia_list_changes (list, row_key, change, before, after, by_id, by_name, by_as) values ('case_templates', 'made-up-template', 'changed', $1::jsonb, $2::jsonb, $3, 'Dr Made-up Backup', 'admin') returning id",
        [JSON.stringify({ label: "Old" }), JSON.stringify({ label: "New" }), author.id],
      )
    ).id;
    const settings = (await one<{ id: string }>("select id from mission_anesthesia_settings where scope_key = 'org' and demo_space is null")).id;
    await pool.query("update mission_anesthesia_settings set destinations = $2::jsonb, sheet_keepers = 'anesthesia_staff', updated_by_id = $3 where id = $1", [
      settings, JSON.stringify([{ key: "ward_b", label: "Ward B" }]), author.id,
    ]);

    const mine: Record<string, string[]> = {
      patients: [patient],
      surgical_cases: [c],
      case_infusion_steps: [drip],
      case_handoffs: [handoff],
      anesthesia_requests: [request],
      anesthesia_request_events: [event],
      mission_anesthesia_settings: [settings],
      anesthesia_list_changes: [listChange],
      mission_drug_sheet_rows: [sheet],
      mission_drug_sheet_changes: [change],
      patient_media: [media],
    };
    const snapshot = async () => {
      const out: Record<string, unknown> = {};
      for (const [table, ids] of Object.entries(mine)) {
        if (table === "patients") continue;
        out[table] = (await q<{ row: Record<string, unknown> }>(`select to_jsonb(t) - 'updated_at' as row from "${table}" t where id = any($1::uuid[]) order by id`, [ids])).map((r) => r.row);
      }
      return out;
    };
    const before = await snapshot();
    for (const [table, rows] of Object.entries(before)) expect(`${table}: ${(rows as unknown[]).length}`).toBe(`${table}: 1`);

    const tables = ["patients", ...ANESTHESIA_BACKUP_TABLES, ...ANESTHESIA_ROUND2_BACKUP_TABLES, "patient_media"];
    const { tablesData } = await backupGen.collectTablesData(tables);
    for (const table of TABLES) expect(`${table}: ${(tablesData[table]?.records ?? []).length > 0}`).toBe(`${table}: true`);
    // Only this test's rows, so the restore touches nothing else in the scratch database.
    const backup = {
      version: 1,
      tables: Object.fromEntries(
        Object.entries(tablesData).map(([name, t]) => [name, { columns: t.columns, records: t.records.filter((r) => (mine[name] ?? []).includes(r.id)) }]),
      ),
    };
    // No backup carries a demo space.
    expect(JSON.stringify(backup)).not.toContain("demo_space");
    expect(JSON.stringify(backup)).not.toContain("demoSpace");

    const remove = async () => {
      await pool.query("delete from patients where id = $1", [patient]);
      await pool.query("delete from mission_drug_sheet_rows where id = $1", [sheet]);
      await pool.query("delete from mission_anesthesia_settings where id = $1", [settings]);
      await pool.query("delete from anesthesia_list_changes where id = $1", [listChange]);
      for (const [table, ids] of Object.entries(mine)) expect(`${table}: ${await count(table, "id = any($1::uuid[])", [ids])}`).toBe(`${table}: 0`);
    };
    await remove();
    const results = await restore.executeRestore({ backupData: backup as never, selectedTables: tables, conflictStrategy: "skip" });
    expect(results.filter((r) => r.failed > 0 || (r.errors ?? []).length > 0)).toEqual([]);
    expect(await snapshot()).toEqual(before);
    // The request came back open and stayed open: the case it was restored after closed nothing.
    expect(await one("select closed_at from anesthesia_requests where id = $1", [request])).toEqual({ closed_at: null });

    // A backup made before this round: no new table, and none of the new columns.
    const old = {
      version: 1,
      tables: Object.fromEntries(
        ["patients", "surgical_cases", "patient_media"].map((name) => {
          const gone = new Set(name === "surgical_cases" ? ["kind", "short_kind"] : name === "patient_media" ? ["case_id"] : []);
          const t = backup.tables[name];
          return [
            name,
            {
              columns: t.columns.filter((col) => !gone.has(col)),
              records: t.records.map((r) => Object.fromEntries(Object.entries(r).filter(([key]) => !gone.has(key)))),
            },
          ];
        }),
      ),
    };
    await remove();
    const oldResults = await restore.executeRestore({ backupData: old as never, selectedTables: ["patients", "surgical_cases", "patient_media"], conflictStrategy: "skip" });
    expect(oldResults.filter((r) => r.failed > 0 || (r.errors ?? []).length > 0)).toEqual([]);
    expect(await one("select kind, short_kind from surgical_cases where id = $1", [c])).toEqual({ kind: "operation", short_kind: null });
    expect(await one("select case_id, source from patient_media where id = $1", [media])).toEqual({ case_id: null, source: "anesthesia_paper" });
  });

  // --- Demo: a visitor's own copy ---

  test("a visitor's copy carries its own rows, pointing at its own copies; made twice, the same ids", async () => {
    const spaces = await import("@/lib/demo/spaces");
    const { db } = await import("@/db");
    const sara = (await one<{ id: string }>("select id from users where email = 'sara@demo.firstline.local'")).id;
    const c = await one<{ id: string; patient_id: string }>("select id, patient_id from surgical_cases where demo_space is null order by created_at, id limit 1");
    const mission = (await one<{ id: string }>("select id from missions order by created_at, id limit 1")).id;
    const listChangesBefore = await count("anesthesia_list_changes");
    const rolledBack = new Error("rolled back on purpose");
    const seen: Record<string, unknown> = {};

    await db
      .transaction(async (tx) => {
        const run = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) => {
          const { sql } = await import("drizzle-orm");
          const parts = text.split(/\$\d+/);
          const order = [...text.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]) - 1);
          const chunks = parts.flatMap((part, i) => (i < order.length ? [sql.raw(part), sql`${values[order[i]]}`] : [sql.raw(part)]));
          const result = await tx.execute(sql.join(chunks, sql.raw("")));
          return ((result as unknown as { rows?: T[] }).rows ?? (result as unknown as T[])) as T[];
        };
        // The seeded clinic's rows (no space): what every visitor's copy starts from. The requests
        // that were there before this test (the seed's own open one among them) are read now.
        const requestsBefore = await run<{ id: string; patient_id: string }>("select id::text as id, patient_id::text as patient_id from anesthesia_requests where demo_space is null");
        const by = { id: sara, name: "Sara Made-up" };
        const request = (
          await run<{ id: string }>(
            "insert into anesthesia_requests (patient_id, mission_id, scope_key, reason, urgency, asked_by_id, asked_by_name, held_by_id, held_by_name) values ($1::uuid, $2::uuid, $3, 'line', 'now', $4::uuid, $5, $4::uuid, $5) returning id",
            [c.patient_id, mission, mission, by.id, by.name],
          )
        )[0].id;
        const event = (await run<{ id: string }>("insert into anesthesia_request_events (request_id, what, by_id, by_name) values ($1::uuid, 'asked', $2::uuid, $3) returning id", [request, by.id, by.name]))[0].id;
        const drip = randomUUID();
        await run(
          `insert into case_infusion_steps (${entryColumns}, infusion_id, step, drug) values ($1::uuid, $2::uuid, $3::uuid, now(), now(), $4::uuid, $5, 'device-made-up', $1::uuid, 'start', 'Made-up drip')`,
          [drip, c.id, c.patient_id, by.id, by.name],
        );
        const seededHandoffs = (await run<{ id: string }>("select id::text as id from case_handoffs where demo_space is null")).map((r) => r.id);
        expect(seededHandoffs).toHaveLength(SEEDED.case_handoffs);
        const handoff = randomUUID();
        await run(
          `insert into case_handoffs (${entryColumns}, went_to, went_to_label, receiver_user_id, receiver_name) values ($1::uuid, $2::uuid, $3::uuid, now(), now(), $4::uuid, $5, 'device-made-up', 'ward', 'Ward', $4::uuid, $5)`,
          [handoff, c.id, c.patient_id, by.id, by.name],
        );
        const settings = (await run<{ id: string }>("insert into mission_anesthesia_settings (mission_id, scope_key, updated_by_id, updated_by_name) values ($1::uuid, $2, $3::uuid, $4) returning id", [mission, mission, by.id, by.name]))[0].id;
        const sheet = (await run<{ id: string }>("insert into mission_drug_sheet_rows (mission_id, scope_key, name, updated_by_id) values ($1::uuid, $2, 'Made-up copy drug', $3::uuid) returning id", [mission, mission, by.id]))[0].id;
        const change = (await run<{ id: string }>("insert into mission_drug_sheet_changes (row_id, mission_id, part, by_id, via) values ($1::uuid, $2::uuid, 'row', $3::uuid, 'web') returning id", [sheet, mission, by.id]))[0].id;
        await run("insert into anesthesia_list_changes (list, row_key, change, by_as) values ('drug_list', 'made-up-copy-drug', 'added', 'admin')");

        // The visitor: their own account, made from Sara's, in a new space.
        const space = spaces.newSpaceId();
        const own = randomUUID();
        await run(
          `insert into users select (jsonb_populate_record(null::users, to_jsonb(src) || $2::jsonb)).* from users src where src.id = $1::uuid`,
          [sara, JSON.stringify({ id: own, email: `zz-anes2-visitor-${own.slice(0, 8)}@demo.firstline.local`, demo_space: space })],
        );
        const copyOf = (id: string) => spaces.demoCopyId(space, id);
        const inSpace = async () => {
          const out: Record<string, string[]> = {};
          for (const table of TABLES) {
            if (table === "anesthesia_list_changes") continue;
            out[table] = (await run<{ id: string }>(`select id::text as id from "${table}" where demo_space = $1::uuid order by 1`, [space])).map((r) => r.id);
          }
          return out;
        };

        await spaces.copyTemplateIntoSpace(tx as never, space, [{ templateId: sara, copyId: own }]);
        const first = await inSpace();
        // A request belongs to a patient: the copy carries the requests of the patients it
        // copied, each with its lines of history, and no other.
        const copiedPatients = new Set((await run<{ id: string }>("select id::text as id from patients where demo_space = $1::uuid", [space])).map((r) => r.id));
        const seededRequests = requestsBefore.filter((r) => copiedPatients.has(copyOf(r.patient_id))).map((r) => r.id);
        const seededLines: string[] = [];
        for (const id of seededRequests) {
          seededLines.push(...(await run<{ id: string }>("select id::text as id from anesthesia_request_events where request_id = $1::uuid", [id])).map((r) => r.id));
        }
        // A table keyed by a mission: every row of the seeded clinic (no space) has its copy.
        const copiesOfAll = async (table: string) =>
          (await run<{ id: string }>(`select id::text as id from "${table}" where demo_space is null`)).map((r) => copyOf(r.id)).sort();
        expect(first).toEqual({
          case_infusion_steps: [copyOf(drip)],
          // The seed's own handoff (on the sample case) is copied too.
          case_handoffs: [...seededHandoffs.map(copyOf), copyOf(handoff)].sort(),
          // So are the requests of the patients the copy took, the seed's own among them.
          anesthesia_requests: [request, ...seededRequests].map(copyOf).sort(),
          anesthesia_request_events: [event, ...seededLines].map(copyOf).sort(),
          mission_anesthesia_settings: await copiesOfAll("mission_anesthesia_settings"),
          mission_drug_sheet_rows: await copiesOfAll("mission_drug_sheet_rows"),
          mission_drug_sheet_changes: await copiesOfAll("mission_drug_sheet_changes"),
        });
        expect(first.mission_anesthesia_settings).toContain(copyOf(settings));
        expect(first.mission_drug_sheet_rows).toContain(copyOf(sheet));
        // The history of the sheet: the line written here and the seed's own lines, each copied once.
        const seededSheetLines = (await run<{ id: string }>("select id::text as id from mission_drug_sheet_changes where demo_space is null and id <> $1::uuid", [change])).map((r) => r.id);
        expect(first.mission_drug_sheet_changes).toEqual([change, ...seededSheetLines].map(copyOf).sort());
        // Each copy points at the space's own patient, case, request and row, and at the
        // visitor's own account; the mission is the seeded clinic's.
        const patientCopy = copyOf(c.patient_id);
        expect((await run("select patient_id::text, case_id::text, author_id::text, infusion_id::text from case_infusion_steps where id = $1::uuid", [copyOf(drip)]))[0]).toEqual({
          patient_id: patientCopy, case_id: copyOf(c.id), author_id: own, infusion_id: copyOf(drip),
        });
        expect((await run("select patient_id::text, case_id::text, receiver_user_id::text, receiver_name from case_handoffs where id = $1::uuid", [copyOf(handoff)]))[0]).toEqual({
          patient_id: patientCopy, case_id: copyOf(c.id), receiver_user_id: own, receiver_name: by.name,
        });
        expect((await run("select patient_id::text, mission_id::text, scope_key, asked_by_id::text, held_by_id::text, closed_at from anesthesia_requests where id = $1::uuid", [copyOf(request)]))[0]).toEqual({
          patient_id: patientCopy, mission_id: mission, scope_key: mission, asked_by_id: own, held_by_id: own, closed_at: null,
        });
        expect((await run("select request_id::text, by_id::text from anesthesia_request_events where id = $1::uuid", [copyOf(event)]))[0]).toEqual({ request_id: copyOf(request), by_id: own });
        expect((await run("select mission_id::text, scope_key, updated_by_id::text from mission_anesthesia_settings where id = $1::uuid", [copyOf(settings)]))[0]).toEqual({
          mission_id: mission, scope_key: mission, updated_by_id: own,
        });
        expect((await run("select row_id::text, by_id::text from mission_drug_sheet_changes where id = $1::uuid", [copyOf(change)]))[0]).toEqual({ row_id: copyOf(sheet), by_id: own });
        // The seed's own request: the visitor's copy is of the copy of its patient, open and untaken.
        for (const id of seededRequests) {
          const [original] = await run<{ patient_id: string; closed: boolean; held: boolean }>(
            "select patient_id::text, closed_at is not null as closed, held_by_id is not null as held from anesthesia_requests where id = $1::uuid", [id]);
          expect((await run("select patient_id::text, closed_at is not null as closed, held_by_id is not null as held from anesthesia_requests where id = $1::uuid", [copyOf(id)]))[0]).toEqual({
            patient_id: copyOf(original.patient_id), closed: original.closed, held: original.held,
          });
        }
        // The seeded clinic's rows are as they were, and the lists' history has no copy.
        expect((await run<{ n: number }>("select count(*)::int as n from anesthesia_requests where id = $1::uuid and demo_space is null and closed_at is null", [request]))[0].n).toBe(1);
        expect((await run<{ n: number }>("select count(*)::int as n from anesthesia_list_changes"))[0].n).toBe(listChangesBefore + 1);

        // Made again: nothing new, the same ids.
        await spaces.copyTemplateIntoSpace(tx as never, space, [{ templateId: sara, copyId: own }]);
        expect(await inSpace()).toEqual(first);
        seen.done = true;
        throw rolledBack;
      })
      .catch((error) => {
        if (error !== rolledBack) throw error;
      });
    expect(seen.done).toBe(true);
    // Nothing of it stayed.
    expect(await count("mission_drug_sheet_rows", "name = 'Made-up copy drug'")).toBe(0);
    expect(await count("anesthesia_list_changes")).toBe(listChangesBefore);
  }, 60_000);
});
