// The specialty mirror against a real Postgres: users.doctor_specialty and patients.specialties
// on one side, user_specialties and patient_specialties on the other, kept equal in both
// directions by the triggers of db/migrations/specialties_mirror.sql.
//
// Runs only when SPECIALTIES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`:
//
//   SPECIALTIES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/specialties
//
// It adds made-up people, patients and specialties and removes them again. It creates the sync
// publication (FOR ALL TABLES) if the database has none, and drops the one it created.
//
// Row writes are counted with pg_stat_xact_user_tables (rows of each table inserted, updated
// and deleted), read before and after inside one transaction: "writes nothing" and "cannot
// loop" are numbers here, not impressions.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { BUILTIN_SPECIALTY_FIELDS, builtinFieldId, builtinSpecialtyId } from "./builtin";

const url = process.env.SPECIALTIES_TEST_DATABASE_URL;

const SPINE = "Spine";
const FOOT = "Foot & Ankle";
const HAND = "Hand & Upper Extremity";
const TRAUMA = "Orthopedic Trauma";
const id = (key: string) => builtinSpecialtyId(key);

type Writes = { ins: number; upd: number; del: number };
type Counted = Record<string, Writes>;
const NONE: Writes = { ins: 0, upd: 0, del: 0 };

describe.skipIf(!url)("the specialty mirror, on a scratch database", () => {
  let c: Client;
  const tag = randomUUID().slice(0, 8);
  const people: string[] = [];
  const patientIds: string[] = [];
  const madeSpecialties: string[] = [];
  let madePublication = false;

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []): Promise<T[]> =>
    (await c.query(text, values)).rows as T[];

  /**
   * Rows written so far, per table, as this connection has them pending. The view also holds
   * what earlier transactions of this connection wrote and has not handed on yet, so a count
   * is always the difference between two readings inside one transaction.
   */
  async function reading(): Promise<Counted> {
    const rows = await q<{ relname: string; ins: string; upd: string; del: string }>(
      `select relname, n_tup_ins as ins, n_tup_upd as upd, n_tup_del as del
         from pg_stat_xact_user_tables
        where relname in ('users', 'patients', 'user_specialties', 'patient_specialties',
                          'specialties', 'specialty_fields')`,
    );
    const out: Counted = {};
    for (const r of rows) out[r.relname] = { ins: Number(r.ins), upd: Number(r.upd), del: Number(r.del) };
    return out;
  }

  /** Runs `fn` in one transaction and answers the rows it wrote, per table. */
  async function counted(fn: () => Promise<void>): Promise<Counted> {
    await c.query("begin");
    try {
      const start = await reading();
      await fn();
      const end = await reading();
      await c.query("commit");
      const out: Counted = {};
      for (const [table, e] of Object.entries(end)) {
        const s = start[table] ?? NONE;
        out[table] = { ins: e.ins - s.ins, upd: e.upd - s.upd, del: e.del - s.del };
      }
      return out;
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
  }

  async function person(names: string[]): Promise<string> {
    const uid = randomUUID();
    await c.query(
      `insert into users (id, email, first_name, last_name, account_type, doctor_specialty)
       values ($1, $2, 'Test', 'Person', 'Doctor', $3::text[])`,
      [uid, `spec-${tag}-${uid.slice(0, 8)}@example.test`, names],
    );
    people.push(uid);
    return uid;
  }

  async function patient(names: string[]): Promise<string> {
    const pid = randomUUID();
    await c.query(
      `insert into patients (id, first_name, last_name, specialties) values ($1, 'Test', $2, $3::text[])`,
      [pid, `Patient ${tag}`, names],
    );
    patientIds.push(pid);
    return pid;
  }

  const arrayOf = async (uid: string) =>
    (await q<{ a: string[] }>("select doctor_specialty as a from users where id = $1", [uid]))[0].a;
  const patientArrayOf = async (pid: string) =>
    (await q<{ a: string[] }>("select specialties as a from patients where id = $1", [pid]))[0].a;
  const rowsOf = async (uid: string) =>
    (
      await q<{ name: string }>(
        `select s.name from user_specialties us join specialties s on s.id = us.specialty_id
          where us.user_id = $1 order by us.position`,
        [uid],
      )
    ).map((r) => r.name);
  const patientRowsOf = async (pid: string) =>
    (
      await q<{ name: string }>(
        `select s.name from patient_specialties ps join specialties s on s.id = ps.specialty_id
          where ps.patient_id = $1 order by ps.position`,
        [pid],
      )
    ).map((r) => r.name);
  const outOfStep = () => q<{ kind: string; id: string }>("select kind, id from specialties_in_step()");
  const guard = async () =>
    (await q<{ g: string | null }>("select current_setting('firstline.specialty_mirror', true) as g"))[0].g ?? "";

  async function specialty(name: string): Promise<string> {
    const sid = randomUUID();
    await c.query(
      `insert into specialties (id, field_id, key, name) values ($1, $2, $3, $4)`,
      [sid, builtinFieldId("orthopedics"), `test_${tag}_${sid.slice(0, 8)}`, name],
    );
    madeSpecialties.push(sid);
    return sid;
  }

  beforeAll(async () => {
    c = new Client({ connectionString: url });
    await c.connect();
  });

  afterAll(async () => {
    if (!c) return;
    await c.query("rollback").catch(() => {});
    await c.query("delete from patients where id = any($1::uuid[])", [patientIds]);
    await c.query("delete from users where id = any($1::uuid[])", [people]);
    await c.query("delete from specialties where id = any($1::uuid[])", [madeSpecialties]);
    await c.query("drop table if exists specialty_no_key_probe");
    if (madePublication) await c.query("drop publication if exists powersync");
    await c.end();
  });

  test("the database starts in step, with the built-in rows", async () => {
    expect(await outOfStep()).toEqual([]);
    const fields = await q<{ id: string; key: string; name: string; beta: boolean; in_use: boolean }>(
      "select id, key, name, beta, in_use from specialty_fields order by sort",
    );
    expect(fields).toEqual(
      BUILTIN_SPECIALTY_FIELDS.map((f) => ({
        id: builtinFieldId(f.key),
        key: f.key,
        name: f.name,
        beta: f.beta,
        in_use: f.inUse,
      })),
    );
    const builtin = BUILTIN_SPECIALTY_FIELDS.flatMap((f) =>
      f.specialties.map((s) => ({ id: builtinSpecialtyId(s.key), field_id: builtinFieldId(f.key), key: s.key, name: s.name })),
    );
    const stored = await q(
      "select id, field_id, key, name from specialties where id = any($1::uuid[]) order by key",
      [builtin.map((s) => s.id)],
    );
    expect(stored).toEqual([...builtin].sort((a, b) => a.key.localeCompare(b.key)));
  });

  describe("a person's or patient's names are written", () => {
    test("a new person gets one row per name, in order", async () => {
      const uid = await person([SPINE, FOOT]);
      expect(await rowsOf(uid)).toEqual([SPINE, FOOT]);
      expect(await arrayOf(uid)).toEqual([SPINE, FOOT]);
    });

    test("changing the names writes only the rows that differ, and the person once", async () => {
      const uid = await person([SPINE, FOOT]);
      const w = await counted(async () => {
        await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [FOOT, HAND]]);
      });
      expect(await rowsOf(uid)).toEqual([FOOT, HAND]);
      // Spine goes, Hand comes, Foot & Ankle moves from second to first.
      expect(w.user_specialties).toEqual({ ins: 1, upd: 1, del: 1 });
      expect(w.users).toEqual({ ins: 0, upd: 1, del: 0 });
    });

    test("spelling with other case or outer spaces still matches; the names stay as written", async () => {
      const uid = await person(["  spine ", "FOOT & ANKLE"]);
      expect(await rowsOf(uid)).toEqual([SPINE, FOOT]);
      expect(await arrayOf(uid)).toEqual(["  spine ", "FOOT & ANKLE"]);
      expect(await outOfStep()).toEqual([]);
    });

    test("a name that matches nothing is kept and gets no row", async () => {
      const uid = await person([SPINE, `No such specialty ${tag}`]);
      expect(await rowsOf(uid)).toEqual([SPINE]);
      expect(await arrayOf(uid)).toEqual([SPINE, `No such specialty ${tag}`]);
      expect(await outOfStep()).toEqual([]);
    });

    test("a name given twice is one row", async () => {
      const uid = await person([SPINE, FOOT, "spine"]);
      expect(await rowsOf(uid)).toEqual([SPINE, FOOT]);
      expect(await outOfStep()).toEqual([]);
    });

    test("no names, no rows; clearing the names removes the rows", async () => {
      const none = await person([]);
      expect(await rowsOf(none)).toEqual([]);
      const uid = await person([SPINE, TRAUMA]);
      await c.query("update users set doctor_specialty = '{}' where id = $1", [uid]);
      expect(await rowsOf(uid)).toEqual([]);
      expect(await outOfStep()).toEqual([]);
    });

    test("the same for a patient", async () => {
      const pid = await patient([TRAUMA, `Something else ${tag}`]);
      expect(await patientRowsOf(pid)).toEqual([TRAUMA]);
      const w = await counted(async () => {
        await c.query("update patients set specialties = $2::text[] where id = $1", [pid, [HAND, TRAUMA]]);
      });
      expect(await patientRowsOf(pid)).toEqual([HAND, TRAUMA]);
      expect(await patientArrayOf(pid)).toEqual([HAND, TRAUMA]);
      expect(w.patient_specialties).toEqual({ ins: 1, upd: 1, del: 0 });
      expect(w.patients).toEqual({ ins: 0, upd: 1, del: 0 });
      expect(await outOfStep()).toEqual([]);
    });
  });

  describe("rows are written", () => {
    test("a new row adds the name; the person is written once and no row twice", async () => {
      const uid = await person([SPINE]);
      const w = await counted(async () => {
        await c.query("insert into user_specialties (user_id, specialty_id, position) values ($1, $2, 1)", [uid, id("hand")]);
      });
      expect(await arrayOf(uid)).toEqual([SPINE, HAND]);
      expect(w.users).toEqual({ ins: 0, upd: 1, del: 0 });
      expect(w.user_specialties).toEqual({ ins: 1, upd: 0, del: 0 });
      expect(await outOfStep()).toEqual([]);
    });

    test("removing a row removes the name and keeps what matched nothing", async () => {
      const uid = await person([SPINE, `Kept by hand ${tag}`, FOOT]);
      const w = await counted(async () => {
        await c.query("delete from user_specialties where user_id = $1 and specialty_id = $2", [uid, id("spine")]);
      });
      // Held names first, then the names that match nothing, in their order.
      expect(await arrayOf(uid)).toEqual([FOOT, `Kept by hand ${tag}`]);
      expect(w.users.upd).toBe(1);
      expect(w.user_specialties).toEqual({ ins: 0, upd: 0, del: 1 });
      expect(await outOfStep()).toEqual([]);
    });

    test("changing the order of rows changes the order of names", async () => {
      const uid = await person([SPINE, FOOT]);
      await c.query(
        "update user_specialties set position = case when specialty_id = $2 then 1 else 0 end where user_id = $1",
        [uid, id("spine")],
      );
      expect(await arrayOf(uid)).toEqual([FOOT, SPINE]);
      expect(await outOfStep()).toEqual([]);
    });

    test("the same for a patient", async () => {
      const pid = await patient([]);
      await c.query("insert into patient_specialties (patient_id, specialty_id) values ($1, $2)", [pid, id("anesthesia")]);
      expect(await patientArrayOf(pid)).toEqual(["Anesthesia"]);
      await c.query("delete from patient_specialties where patient_id = $1", [pid]);
      expect(await patientArrayOf(pid)).toEqual([]);
      expect(await outOfStep()).toEqual([]);
    });
  });

  describe("nothing is written when nothing would change", () => {
    test("writing the same names again", async () => {
      const uid = await person([SPINE, FOOT]);
      const w = await counted(async () => {
        await c.query("update users set doctor_specialty = doctor_specialty where id = $1", [uid]);
        await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [SPINE, FOOT]]);
      });
      expect(w.user_specialties ?? NONE).toEqual(NONE);
      expect(w.users).toEqual({ ins: 0, upd: 2, del: 0 });
    });

    test("writing another column of a person or a patient", async () => {
      const uid = await person([SPINE]);
      const pid = await patient([TRAUMA]);
      const w = await counted(async () => {
        await c.query("update users set first_name = 'Changed' where id = $1", [uid]);
        await c.query("update patients set first_name = 'Changed' where id = $1", [pid]);
      });
      expect(w.user_specialties ?? NONE).toEqual(NONE);
      expect(w.patient_specialties ?? NONE).toEqual(NONE);
      expect(w.users.upd).toBe(1);
      expect(w.patients.upd).toBe(1);
    });

    test("writing a row with the values it has", async () => {
      const uid = await person([SPINE]);
      const w = await counted(async () => {
        await c.query("update user_specialties set position = position where user_id = $1", [uid]);
      });
      expect(w.users ?? NONE).toEqual(NONE);
    });

    test("changing a specialty's order or retiring it writes no person and no patient", async () => {
      const w = await counted(async () => {
        await c.query("update specialties set sort = sort, retired_at = now() where id = $1", [id("oncology")]);
        await c.query("update specialties set retired_at = null where id = $1", [id("oncology")]);
      });
      expect(w.users ?? NONE).toEqual(NONE);
      expect(w.patients ?? NONE).toEqual(NONE);
      expect(w.user_specialties ?? NONE).toEqual(NONE);
      expect(w.patient_specialties ?? NONE).toEqual(NONE);
    });

    test("rebuilding everything on a database that is in step", async () => {
      let written = -1;
      const w = await counted(async () => {
        written = Number((await q<{ n: number }>("select specialties_rebuild_holdings() as n"))[0].n);
      });
      expect(written).toBe(0);
      for (const table of ["users", "patients", "user_specialties", "patient_specialties"]) {
        expect(w[table] ?? NONE).toEqual(NONE);
      }
    });
  });

  describe("many at once", () => {
    test("one statement over several people", async () => {
      const ids = [await person([SPINE]), await person([FOOT, HAND]), await person([]), await person([TRAUMA])];
      const w = await counted(async () => {
        await c.query("update users set doctor_specialty = $2::text[] where id = any($1::uuid[])", [ids, [HAND, SPINE]]);
      });
      for (const uid of ids) expect(await rowsOf(uid)).toEqual([HAND, SPINE]);
      // Each person written once, by the statement itself.
      expect(w.users).toEqual({ ins: 0, upd: 4, del: 0 });
      expect(await outOfStep()).toEqual([]);
    });

    test("one statement over several patients, and rows for several people", async () => {
      const pids = [await patient([SPINE]), await patient([]), await patient([FOOT])];
      await c.query("update patients set specialties = array_append(specialties, $2) where id = any($1::uuid[])", [pids, TRAUMA]);
      expect(await patientRowsOf(pids[0])).toEqual([SPINE, TRAUMA]);
      expect(await patientRowsOf(pids[1])).toEqual([TRAUMA]);
      expect(await patientRowsOf(pids[2])).toEqual([FOOT, TRAUMA]);

      const uids = [await person([]), await person([SPINE]), await person([FOOT])];
      const w = await counted(async () => {
        await c.query(
          "insert into user_specialties (user_id, specialty_id, position) select u, $2, 5 from unnest($1::uuid[]) as u",
          [uids, id("pediatrics")],
        );
      });
      expect(await arrayOf(uids[0])).toEqual(["Pediatric Orthopedics"]);
      expect(await arrayOf(uids[1])).toEqual([SPINE, "Pediatric Orthopedics"]);
      expect(await arrayOf(uids[2])).toEqual([FOOT, "Pediatric Orthopedics"]);
      expect(w.users).toEqual({ ins: 0, upd: 3, del: 0 });
      expect(w.user_specialties).toEqual({ ins: 3, upd: 0, del: 0 });
      expect(await outOfStep()).toEqual([]);
    });
  });

  describe("several writes in one transaction", () => {
    test("names, then a row, then names again: each is answered", async () => {
      const uid = await person([FOOT]);
      await c.query("begin");
      await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [SPINE]]);
      expect(await guard()).toBe("");
      expect(await rowsOf(uid)).toEqual([SPINE]);
      await c.query("insert into user_specialties (user_id, specialty_id, position) values ($1, $2, 1)", [uid, id("hand")]);
      expect(await guard()).toBe("");
      expect(await arrayOf(uid)).toEqual([SPINE, HAND]);
      await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [TRAUMA]]);
      expect(await rowsOf(uid)).toEqual([TRAUMA]);
      await c.query("commit");
      expect(await arrayOf(uid)).toEqual([TRAUMA]);
      expect(await rowsOf(uid)).toEqual([TRAUMA]);
      expect(await guard()).toBe("");
      expect(await outOfStep()).toEqual([]);
    });

    test("a person and a patient in the same transaction", async () => {
      const uid = await person([]);
      const pid = await patient([]);
      await c.query("begin");
      await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [SPINE]]);
      await c.query("insert into patient_specialties (patient_id, specialty_id) values ($1, $2)", [pid, id("spine")]);
      await c.query("update patients set specialties = array_append(specialties, $2) where id = $1", [pid, HAND]);
      await c.query("commit");
      expect(await rowsOf(uid)).toEqual([SPINE]);
      expect(await patientArrayOf(pid)).toEqual([SPINE, HAND]);
      expect(await patientRowsOf(pid)).toEqual([SPINE, HAND]);
      expect(await outOfStep()).toEqual([]);
    });

    test("a transaction that is rolled back leaves both sides as they were, and no guard behind", async () => {
      const uid = await person([SPINE]);
      await c.query("begin");
      await c.query("select set_config('firstline.specialty_mirror', 'busy', true)");
      await c.query("update users set doctor_specialty = '{}' where id = $1", [uid]);
      await c.query("rollback");
      expect(await guard()).toBe("");
      expect(await arrayOf(uid)).toEqual([SPINE]);
      expect(await rowsOf(uid)).toEqual([SPINE]);
      // The same connection answers the next write as usual.
      await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [FOOT]]);
      expect(await rowsOf(uid)).toEqual([FOOT]);
    });

    test("the pause ends with its transaction, also when it commits", async () => {
      const uid = await person([SPINE]);
      await c.query("begin");
      await c.query("select set_config('firstline.specialty_mirror', 'busy', true)");
      expect(await guard()).toBe("busy");
      await c.query("commit");
      expect(await guard()).toBe("");
      await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [HAND]]);
      expect(await rowsOf(uid)).toEqual([HAND]);
    });
  });

  describe("deletes", () => {
    test("deleting a person or a patient takes their rows along, without an error", async () => {
      const uid = await person([SPINE, FOOT]);
      const pid = await patient([TRAUMA]);
      await c.query("delete from users where id = $1", [uid]);
      await c.query("delete from patients where id = $1", [pid]);
      expect(await q("select 1 from user_specialties where user_id = $1", [uid])).toEqual([]);
      expect(await q("select 1 from patient_specialties where patient_id = $1", [pid])).toEqual([]);
      expect(await outOfStep()).toEqual([]);
    });

    test("a specialty somebody holds cannot be deleted; one nobody holds can", async () => {
      const held = await specialty(`Held ${tag}`);
      const free = await specialty(`Free ${tag}`);
      const uid = await person([`Held ${tag}`]);
      expect(await rowsOf(uid)).toEqual([`Held ${tag}`]);
      await expect(c.query("delete from specialties where id = $1", [held])).rejects.toMatchObject({ code: "23503" });
      await c.query("delete from specialties where id = $1", [free]);
      expect(await q("select 1 from specialties where id = $1", [free])).toEqual([]);
      expect(await arrayOf(uid)).toEqual([`Held ${tag}`]);
    });
  });

  describe("the catalogue changes", () => {
    test("a new specialty picks up the people and patients who already name it, writing none of them", async () => {
      const name = `Cardiac ${tag}`;
      const uid = await person([SPINE, name.toUpperCase()]);
      const pid = await patient([name]);
      expect(await rowsOf(uid)).toEqual([SPINE]);
      const w = await counted(async () => {
        await specialty(name);
      });
      expect(await rowsOf(uid)).toEqual([SPINE, name]);
      expect(await patientRowsOf(pid)).toEqual([name]);
      expect(await arrayOf(uid)).toEqual([SPINE, name.toUpperCase()]);
      expect(w.users ?? NONE).toEqual(NONE);
      expect(w.patients ?? NONE).toEqual(NONE);
      expect(await outOfStep()).toEqual([]);
    });

    test("a rename reaches every holder's names, in place, and writes no row", async () => {
      const before = `Before ${tag}`;
      const after = `After ${tag}`;
      const sid = await specialty(before);
      const a = await person([SPINE, before, `Unknown ${tag}`]);
      const b = await person([before.toLowerCase()]);
      const other = await person([FOOT]);
      const pid = await patient([before, TRAUMA]);
      const w = await counted(async () => {
        await c.query("update specialties set name = $2 where id = $1", [sid, after]);
      });
      expect(await arrayOf(a)).toEqual([SPINE, after, `Unknown ${tag}`]);
      expect(await arrayOf(b)).toEqual([after]);
      expect(await arrayOf(other)).toEqual([FOOT]);
      expect(await patientArrayOf(pid)).toEqual([after, TRAUMA]);
      expect(await rowsOf(a)).toEqual([SPINE, after]);
      // Two people and one patient hold it; nobody else is written, and no row is.
      expect(w.users).toEqual({ ins: 0, upd: 2, del: 0 });
      expect(w.patients).toEqual({ ins: 0, upd: 1, del: 0 });
      expect(w.user_specialties ?? NONE).toEqual(NONE);
      expect(w.patient_specialties ?? NONE).toEqual(NONE);
      expect(await outOfStep()).toEqual([]);
    });

    test("a rename onto a name somebody wrote by hand gives them the specialty", async () => {
      const sid = await specialty(`Old ${tag}`);
      const uid = await person([`Wanted ${tag}`]);
      expect(await rowsOf(uid)).toEqual([]);
      await c.query("update specialties set name = $2 where id = $1", [sid, `Wanted ${tag}`]);
      expect(await rowsOf(uid)).toEqual([`Wanted ${tag}`]);
      expect(await outOfStep()).toEqual([]);
    });

    test("two specialties cannot share a name, whatever the case", async () => {
      await expect(specialty("  spine")).rejects.toMatchObject({ code: "23505" });
    });
  });

  describe("pausing, and making the rows again", () => {
    test("the check names who is out of step, and the rebuild puts them back without writing them", async () => {
      const uid = await person([SPINE, FOOT]);
      const pid = await patient([TRAUMA]);
      await c.query("begin");
      await c.query("select set_config('firstline.specialty_mirror', 'busy', true)");
      await c.query("delete from user_specialties where user_id = $1 and specialty_id = $2", [uid, id("spine")]);
      await c.query("update patient_specialties set specialty_id = $2 where patient_id = $1", [pid, id("hand")]);
      await c.query("commit");
      // Paused: the names were not touched, so the two sides disagree now.
      expect(await arrayOf(uid)).toEqual([SPINE, FOOT]);
      const off = await outOfStep();
      expect(off).toContainEqual({ kind: "user", id: uid });
      expect(off).toContainEqual({ kind: "patient", id: pid });

      let written = 0;
      const w = await counted(async () => {
        written = Number((await q<{ n: number }>("select specialties_rebuild_holdings() as n"))[0].n);
      });
      expect(written).toBeGreaterThan(0);
      expect(w.users ?? NONE).toEqual(NONE);
      expect(w.patients ?? NONE).toEqual(NONE);
      expect(await rowsOf(uid)).toEqual([SPINE, FOOT]);
      expect(await patientRowsOf(pid)).toEqual([TRAUMA]);
      expect(await outOfStep()).toEqual([]);
    });

    test("the check also sees a wrong order", async () => {
      const uid = await person([SPINE, FOOT]);
      await c.query("begin");
      await c.query("select set_config('firstline.specialty_mirror', 'busy', true)");
      await c.query("update user_specialties set position = 1 - position where user_id = $1", [uid]);
      await c.query("commit");
      expect(await outOfStep()).toEqual([{ kind: "user", id: uid }]);
      await c.query("select specialties_rebuild_holdings()");
      expect(await outOfStep()).toEqual([]);
    });

    test("everybody's rows come back from the names alone, catalogue last", async () => {
      await person([SPINE, HAND]);
      await patient([FOOT]);
      // Who holds what, in which order (positions may have gaps; the order is what counts).
      const dump = () =>
        q(
          `select 'u' as k, user_id::text as owner, specialty_id::text as s,
                  row_number() over (partition by user_id order by position)::int as nth
             from user_specialties
           union all
           select 'p', patient_id::text, specialty_id::text,
                  row_number() over (partition by patient_id order by position)::int
             from patient_specialties
           order by 1, 2, 4`,
        );
      const before = await dump();
      expect(before.length).toBeGreaterThan(0);

      // As a restore that brings people and patients back before the catalogue would leave it:
      // no rows, then the catalogue, with nothing answering in between.
      await c.query("begin");
      await c.query("select set_config('firstline.specialty_mirror', 'busy', true)");
      await c.query("create temp table kept_specialties on commit drop as select * from specialties");
      await c.query("delete from user_specialties");
      await c.query("delete from patient_specialties");
      await c.query("delete from specialties");
      await c.query("insert into specialties select * from kept_specialties");
      expect((await q("select 1 from user_specialties")).length).toBe(0);
      const written = Number((await q<{ n: number }>("select specialties_rebuild_holdings() as n"))[0].n);
      await c.query("commit");

      expect(written).toBe(before.length);
      expect(await dump()).toEqual(before);
      expect(await outOfStep()).toEqual([]);
    });
  });

  describe("under the sync publication (FOR ALL TABLES)", () => {
    test("an update and a delete succeed on each of the four tables", async () => {
      const existing = await q<{ puballtables: boolean }>("select puballtables from pg_publication");
      if (!existing.some((p) => p.puballtables)) {
        await c.query("create publication powersync for all tables");
        madePublication = true;
      }
      const published = await q<{ tablename: string }>(
        `select tablename from pg_publication_tables
          where schemaname = 'public'
            and tablename in ('specialty_fields', 'specialties', 'user_specialties', 'patient_specialties')`,
      );
      expect(new Set(published.map((p) => p.tablename)).size).toBe(4);

      // The proof that the publication is in force here: a table with no primary key
      // refuses an update.
      await c.query("drop table if exists specialty_no_key_probe");
      await c.query("create table specialty_no_key_probe (n integer)");
      await c.query("insert into specialty_no_key_probe values (1)");
      await expect(c.query("update specialty_no_key_probe set n = 2")).rejects.toMatchObject({ code: "55000" });
      await c.query("drop table specialty_no_key_probe");

      const fieldId = randomUUID();
      const specialtyId = randomUUID();
      const uid = await person([]);
      const pid = await patient([]);
      await c.query("insert into specialty_fields (id, key, name) values ($1, $2, $3)", [fieldId, `probe_${tag}`, `Probe ${tag}`]);
      await c.query("insert into specialties (id, field_id, key, name) values ($1, $2, $3, $4)", [
        specialtyId,
        fieldId,
        `probe_${tag}`,
        `Probe ${tag}`,
      ]);
      await c.query("insert into user_specialties (user_id, specialty_id) values ($1, $2)", [uid, specialtyId]);
      await c.query("insert into patient_specialties (patient_id, specialty_id) values ($1, $2)", [pid, specialtyId]);

      const changed = async (text: string, values: unknown[]) => (await c.query(text, values)).rowCount;
      expect(await changed("update user_specialties set position = 3 where user_id = $1", [uid])).toBe(1);
      expect(await changed("update patient_specialties set position = 3 where patient_id = $1", [pid])).toBe(1);
      expect(await changed("update specialties set sort = 99 where id = $1", [specialtyId])).toBe(1);
      expect(await changed("update specialty_fields set in_use = true where id = $1", [fieldId])).toBe(1);
      expect(await changed("delete from user_specialties where user_id = $1", [uid])).toBe(1);
      expect(await changed("delete from patient_specialties where patient_id = $1", [pid])).toBe(1);
      expect(await changed("delete from specialties where id = $1", [specialtyId])).toBe(1);
      expect(await changed("delete from specialty_fields where id = $1", [fieldId])).toBe(1);
      expect(await outOfStep()).toEqual([]);
    });
  });
});
