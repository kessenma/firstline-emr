// The specialty copy against a real Postgres: users.doctor_specialty and patients.specialties
// are what is written, user_specialties and patient_specialties follow, one way, by the
// triggers of db/migrations/specialties.sql.
//
// Runs only when SPECIALTIES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`:
//
//   SPECIALTIES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/specialties/copy.db.test.ts
//
// It adds made-up people, patients and specialties and removes them again. It creates the sync
// publication (FOR ALL TABLES) if the database has none, and removes the one it created.
//
// Row writes are counted with pg_stat_xact_user_tables (rows of each table inserted, updated
// and deleted), read before and after inside one transaction: "writes nothing" and "never
// writes a person or a patient" are numbers here, not impressions.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { Client } from "pg";
import { CLINICIAN } from "@firstline/shared/user";
import {
  BUILTIN_SPECIALTY_FIELDS,
  builtinFieldId,
  builtinSpecialtyId,
  unsortedSpecialtyId,
  unsortedSpecialtyKey,
} from "./builtin";

const url = process.env.SPECIALTIES_TEST_DATABASE_URL;

const SPINE = "Spine";
const FOOT = "Foot & Ankle";
const HAND = "Hand & Upper Extremity";
const TRAUMA = "Orthopedic Trauma";
const id = (key: string) => builtinSpecialtyId(key);
const TABLES = ["specialty_fields", "specialties", "user_specialties", "patient_specialties"];

type Writes = { ins: number; upd: number; del: number };
type Counted = Record<string, Writes>;
const NONE: Writes = { ins: 0, upd: 0, del: 0 };

function idOf(text: string): string {
  const hex = createHash("md5").update(text).digest("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

describe.skipIf(!url)("the specialty copy, on a scratch database", () => {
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
      for (const table of ["users", "patients", ...TABLES]) {
        const e = end[table] ?? NONE;
        const s = start[table] ?? NONE;
        out[table] = { ins: e.ins - s.ins, upd: e.upd - s.upd, del: e.del - s.del };
      }
      return out;
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
  }

  async function person(names: string[] | null, more: { space?: string; approved?: boolean } = {}): Promise<string> {
    const uid = randomUUID();
    await c.query(
      `insert into users (id, email, first_name, last_name, account_type, doctor_specialty, demo_space, authorized)
       values ($1, $2, 'Test', 'Person', $6, $3::text[], $4, $5)`,
      [uid, `spec-${tag}-${uid.slice(0, 8)}@example.test`, names, more.space ?? null, more.approved ?? null, CLINICIAN],
    );
    people.push(uid);
    return uid;
  }

  async function patient(names: string[] | null, space: string | null = null): Promise<string> {
    const pid = randomUUID();
    await c.query(
      `insert into patients (id, first_name, last_name, specialties, demo_space)
       values ($1, 'Test', $2, $3::text[], $4)`,
      [pid, `Patient ${tag}`, names, space],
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

  async function specialty(name: string): Promise<string> {
    const sid = randomUUID();
    await c.query(`insert into specialties (id, field_id, key, name) values ($1, $2, $3, $4)`, [
      sid,
      builtinFieldId("orthopedics"),
      `test_${tag}_${sid.slice(0, 8)}`,
      name,
    ]);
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
    await c.query("delete from specialties where key like 'unsorted:%' and name like $1", [`%${tag}%`]);
    await c.query("drop table if exists specialty_no_key_probe");
    if (madePublication) await c.query("drop publication if exists powersync");
    await c.end();
  });

  test("the database starts in step, with the built-in rows and a primary key on each table", async () => {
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
    // The demo seed holds no name that matches nothing.
    expect(await q("select 1 from specialties where field_id = $1", [builtinFieldId("unsorted")])).toEqual([]);

    const keys = await q<{ t: string }>(
      `select conrelid::regclass::text as t from pg_constraint
        where contype = 'p' and conrelid::regclass::text = any($1::text[]) order by 1`,
      [TABLES],
    );
    expect(keys.map((k) => k.t)).toEqual([...TABLES].sort());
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
      // The person: once, by the statement itself.
      expect(w.users).toEqual({ ins: 0, upd: 1, del: 0 });
      expect(w.specialties).toEqual(NONE);
    });

    test("spelling with other case or outer white space still matches; the names stay as written", async () => {
      const uid = await person(["  spine \t", "FOOT & ANKLE\n"]);
      expect(await rowsOf(uid)).toEqual([SPINE, FOOT]);
      expect(await arrayOf(uid)).toEqual(["  spine \t", "FOOT & ANKLE\n"]);
      expect(await outOfStep()).toEqual([]);
    });

    test("a name given twice is one row; a blank or missing element is none", async () => {
      const uid = await person([SPINE, "", FOOT, "spine", "   ", null as unknown as string]);
      expect(await rowsOf(uid)).toEqual([SPINE, FOOT]);
      expect((await arrayOf(uid)).length).toBe(6);
      expect(await outOfStep()).toEqual([]);
    });

    test("no names, no rows; clearing the names removes the rows", async () => {
      expect(await rowsOf(await person([]))).toEqual([]);
      expect(await rowsOf(await person(null))).toEqual([]);
      const uid = await person([SPINE, TRAUMA]);
      await c.query("update users set doctor_specialty = '{}' where id = $1", [uid]);
      expect(await rowsOf(uid)).toEqual([]);
      const other = await person([SPINE]);
      await c.query("update users set doctor_specialty = null where id = $1", [other]);
      expect(await rowsOf(other)).toEqual([]);
      expect(await outOfStep()).toEqual([]);
    });

    test("the same for a patient", async () => {
      const pid = await patient([TRAUMA, SPINE]);
      expect(await patientRowsOf(pid)).toEqual([TRAUMA, SPINE]);
      const w = await counted(async () => {
        await c.query("update patients set specialties = $2::text[] where id = $1", [pid, [HAND, TRAUMA]]);
      });
      expect(await patientRowsOf(pid)).toEqual([HAND, TRAUMA]);
      expect(await patientArrayOf(pid)).toEqual([HAND, TRAUMA]);
      expect(w.patient_specialties).toEqual({ ins: 1, upd: 1, del: 1 });
      expect(w.patients).toEqual({ ins: 0, upd: 1, del: 0 });
      expect(await outOfStep()).toEqual([]);
    });

    test("a row's id is worked out from its pair, the same on every server", async () => {
      const uid = await person([SPINE]);
      const pid = await patient([FOOT]);
      expect(await q("select id from user_specialties where user_id = $1", [uid])).toEqual([
        { id: idOf(`firstline:user_specialty:${uid}:${id("spine")}`) },
      ]);
      expect(await q("select id from patient_specialties where patient_id = $1", [pid])).toEqual([
        { id: idOf(`firstline:patient_specialty:${pid}:${id("foot_and_ankle")}`) },
      ]);
      // An insert cannot choose another id, and a write cannot change it.
      await c.query("update users set doctor_specialty = '{}' where id = $1", [uid]);
      await c.query("insert into user_specialties (id, user_id, specialty_id) values ($1, $2, $3)", [
        randomUUID(),
        uid,
        id("spine"),
      ]);
      await c.query("update user_specialties set id = $2 where user_id = $1", [uid, randomUUID()]);
      expect(await q("select id from user_specialties where user_id = $1", [uid])).toEqual([
        { id: idOf(`firstline:user_specialty:${uid}:${id("spine")}`) },
      ]);
      await c.query("delete from user_specialties where user_id = $1", [uid]);
    });
  });

  describe("a name that matches no specialty", () => {
    test("becomes a retired specialty of the field `unsorted`, held like any other; the name stays", async () => {
      const name = `Cardiology (made up ${tag})`;
      let uid = "";
      const w = await counted(async () => {
        uid = await person([SPINE, name]);
      });
      expect(await rowsOf(uid)).toEqual([SPINE, name]);
      expect(await arrayOf(uid)).toEqual([SPINE, name]);
      expect(w.specialties).toEqual({ ins: 1, upd: 0, del: 0 });
      expect(w.specialty_fields).toEqual(NONE);
      expect(w.users).toEqual({ ins: 1, upd: 0, del: 0 });
      const [row] = await q<{ id: string; key: string; field_id: string; retired: boolean; on_patients: boolean }>(
        "select id, key, field_id, retired_at is not null as retired, on_patients from specialties where name = $1",
        [name],
      );
      expect(row).toEqual({
        id: unsortedSpecialtyId(name),
        key: unsortedSpecialtyKey(name),
        field_id: builtinFieldId("unsorted"),
        retired: true,
        on_patients: true,
      });
      expect(await outOfStep()).toEqual([]);
    });

    test("is one specialty however it is spelled and whoever holds it", async () => {
      const name = `General surgery ${tag}`;
      const first = await patient([`  ${name}`]);
      const second = await patient([name.toUpperCase(), FOOT]);
      const uid = await person([`${name}\n`]);
      const rows = await q<{ id: string; name: string }>(
        "select id, name from specialties where lower(name) = lower($1)",
        [name],
      );
      // One row, under the spelling first seen, without its outer white space.
      expect(rows).toEqual([{ id: unsortedSpecialtyId(name), name }]);
      expect(await patientRowsOf(first)).toEqual([name]);
      expect(await patientRowsOf(second)).toEqual([name, FOOT]);
      expect(await rowsOf(uid)).toEqual([name]);
      // Every array is as it was written.
      expect(await patientArrayOf(first)).toEqual([`  ${name}`]);
      expect(await patientArrayOf(second)).toEqual([name.toUpperCase(), FOOT]);
      expect(await arrayOf(uid)).toEqual([`${name}\n`]);
      expect(await outOfStep()).toEqual([]);
    });

    test("may be of any length: the write that held it before still succeeds", async () => {
      const long = `Long ${tag} ` + Array.from({ length: 400 }, (_, i) => createHash("md5").update(String(i)).digest("hex")).join("");
      expect(long.length).toBeGreaterThan(12000);
      const uid = await person([long, SPINE]);
      expect(await rowsOf(uid)).toEqual([long, SPINE]);
      expect(await q("select id from specialties where name = $1", [long])).toEqual([{ id: unsortedSpecialtyId(long) }]);
      // The same name in another spelling is still the same specialty.
      const other = await person([`  ${long.toUpperCase()}`]);
      expect(await q("select specialty_id from user_specialties where user_id = $1", [other])).toEqual([
        { specialty_id: unsortedSpecialtyId(long) },
      ]);
      await expect(
        c.query("insert into specialties (field_id, key, name) values ($1, $2, $3)", [
          builtinFieldId("unsorted"),
          `test_${tag}_long`,
          long.toLowerCase(),
        ]),
      ).rejects.toMatchObject({ code: "23505" });
      expect(await outOfStep()).toEqual([]);
    });

    test("stays when its last holder lets go of it", async () => {
      const name = `Left behind ${tag}`;
      const uid = await person([name]);
      await c.query("update users set doctor_specialty = '{}' where id = $1", [uid]);
      expect(await rowsOf(uid)).toEqual([]);
      expect(await q("select 1 as there from specialties where id = $1", [unsortedSpecialtyId(name)])).toEqual([
        { there: 1 },
      ]);
    });

    test("a specialty arriving under that name takes its holders over (the catalogue restored after the people)", async () => {
      const name = `Arrives later ${tag}`;
      const uid = await person([name, SPINE]);
      const pid = await patient([name.toLowerCase()]);
      const untouched = await person([FOOT]);
      let real = "";
      const w = await counted(async () => {
        real = await specialty(name);
      });
      expect(w.users).toEqual(NONE);
      expect(w.patients).toEqual(NONE);
      expect(await q("select 1 from specialties where id = $1", [unsortedSpecialtyId(name)])).toEqual([]);
      expect(await q("select specialty_id from user_specialties where user_id = $1 order by position", [uid])).toEqual([
        { specialty_id: real },
        { specialty_id: id("spine") },
      ]);
      expect(await q("select specialty_id from patient_specialties where patient_id = $1", [pid])).toEqual([
        { specialty_id: real },
      ]);
      expect(await rowsOf(untouched)).toEqual([FOOT]);
      expect(await arrayOf(uid)).toEqual([name, SPINE]);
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
      expect(w.user_specialties).toEqual(NONE);
      expect(w.specialties).toEqual(NONE);
      expect(w.users).toEqual({ ins: 0, upd: 2, del: 0 });
    });

    test("writing the same names in another spelling", async () => {
      const uid = await person([SPINE, FOOT]);
      const w = await counted(async () => {
        await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [" spine", "FOOT & ANKLE", "Spine"]]);
      });
      expect(w.user_specialties).toEqual(NONE);
      expect(w.users).toEqual({ ins: 0, upd: 1, del: 0 });
      expect(await outOfStep()).toEqual([]);
    });

    test("writing another column of a person or a patient", async () => {
      const uid = await person([SPINE]);
      const pid = await patient([TRAUMA]);
      const w = await counted(async () => {
        await c.query("update users set first_name = 'Changed' where id = $1", [uid]);
        await c.query("update patients set first_name = 'Changed' where id = $1", [pid]);
      });
      expect(w.user_specialties).toEqual(NONE);
      expect(w.patient_specialties).toEqual(NONE);
      expect(w.users.upd).toBe(1);
      expect(w.patients.upd).toBe(1);
    });

    test("making the rows again on a database that is in step", async () => {
      let written = -1;
      const w = await counted(async () => {
        written = Number((await q<{ n: number }>("select specialties_rebuild_holdings() as n"))[0].n);
      });
      expect(written).toBe(0);
      for (const table of ["users", "patients", ...TABLES]) expect(w[table]).toEqual(NONE);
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

    test("one statement over many patients, some with a name that matches nothing", async () => {
      const pids: string[] = [];
      for (let i = 0; i < 40; i++) pids.push(await patient(i % 3 === 0 ? [SPINE] : i % 3 === 1 ? [] : [FOOT, HAND]));
      const extra = `Bulk name ${tag}`;
      const w = await counted(async () => {
        await c.query("update patients set specialties = array_append(specialties, $2) where id = any($1::uuid[])", [
          pids,
          extra,
        ]);
      });
      expect(w.patients).toEqual({ ins: 0, upd: 40, del: 0 });
      expect(w.patient_specialties).toEqual({ ins: 40, upd: 0, del: 0 });
      expect(w.specialties).toEqual({ ins: 1, upd: 0, del: 0 });
      expect(await patientRowsOf(pids[0])).toEqual([SPINE, extra]);
      expect(await patientRowsOf(pids[1])).toEqual([extra]);
      expect(await patientRowsOf(pids[2])).toEqual([FOOT, HAND, extra]);
      expect(await outOfStep()).toEqual([]);
    });
  });

  describe("several writes in one transaction", () => {
    test("each write is followed at once; a person and a patient side by side", async () => {
      const uid = await person([FOOT]);
      const pid = await patient([]);
      await c.query("begin");
      await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [SPINE]]);
      expect(await rowsOf(uid)).toEqual([SPINE]);
      await c.query("update patients set specialties = $2::text[] where id = $1", [pid, [SPINE, HAND]]);
      await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [TRAUMA, SPINE]]);
      expect(await rowsOf(uid)).toEqual([TRAUMA, SPINE]);
      await c.query("update patients set specialties = array_remove(specialties, $2) where id = $1", [pid, SPINE]);
      await c.query("commit");
      expect(await rowsOf(uid)).toEqual([TRAUMA, SPINE]);
      expect(await patientRowsOf(pid)).toEqual([HAND]);
      expect(await outOfStep()).toEqual([]);
    });

    test("a transaction that is rolled back leaves both sides as they were", async () => {
      const uid = await person([SPINE]);
      const name = `Rolled back ${tag}`;
      await c.query("begin");
      await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [name]]);
      expect(await rowsOf(uid)).toEqual([name]);
      await c.query("rollback");
      expect(await arrayOf(uid)).toEqual([SPINE]);
      expect(await rowsOf(uid)).toEqual([SPINE]);
      expect(await q("select 1 from specialties where id = $1", [unsortedSpecialtyId(name)])).toEqual([]);
    });
  });

  describe("deletes", () => {
    test("deleting a person or a patient takes their rows along and leaves the catalogue", async () => {
      const name = `Outlives its holder ${tag}`;
      const uid = await person([SPINE, name]);
      const pid = await patient([TRAUMA]);
      const w = await counted(async () => {
        await c.query("delete from users where id = $1", [uid]);
        await c.query("delete from patients where id = $1", [pid]);
      });
      expect(w.user_specialties).toEqual({ ins: 0, upd: 0, del: 2 });
      expect(w.patient_specialties).toEqual({ ins: 0, upd: 0, del: 1 });
      expect(w.specialties).toEqual(NONE);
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

  describe("one way: nothing writes a person or a patient from the tables", () => {
    test("rows written by hand change no array, are named as out of step, and are put right from the array", async () => {
      const uid = await person([SPINE]);
      const pid = await patient([FOOT]);
      const w = await counted(async () => {
        await c.query("insert into user_specialties (user_id, specialty_id, position) values ($1, $2, 1)", [uid, id("hand")]);
        await c.query("delete from patient_specialties where patient_id = $1", [pid]);
        await c.query("update user_specialties set position = 7 where user_id = $1 and specialty_id = $2", [uid, id("spine")]);
      });
      expect(w.users).toEqual(NONE);
      expect(w.patients).toEqual(NONE);
      expect(await arrayOf(uid)).toEqual([SPINE]);
      expect(await patientArrayOf(pid)).toEqual([FOOT]);
      const off = await outOfStep();
      expect(off).toContainEqual({ kind: "user", id: uid });
      expect(off).toContainEqual({ kind: "patient", id: pid });

      let written = 0;
      const again = await counted(async () => {
        written = Number((await q<{ n: number }>("select specialties_rebuild_holdings() as n"))[0].n);
      });
      // Hand goes, Spine moves back to first, Foot & Ankle comes back.
      expect(written).toBe(3);
      expect(again.user_specialties).toEqual({ ins: 0, upd: 1, del: 1 });
      expect(again.patient_specialties).toEqual({ ins: 1, upd: 0, del: 0 });
      expect(again.users).toEqual(NONE);
      expect(again.patients).toEqual(NONE);
      expect(await rowsOf(uid)).toEqual([SPINE]);
      expect(await patientRowsOf(pid)).toEqual([FOOT]);
      expect(await outOfStep()).toEqual([]);
    });

    test("changing the catalogue writes no person and no patient", async () => {
      const name = `Named anew ${tag}`;
      const sid = await specialty(name);
      const uid = await person([name, SPINE]);
      const w = await counted(async () => {
        await c.query("update specialties set sort = sort + 1, retired_at = now() where id = $1", [id("oncology")]);
        await c.query("update specialties set sort = sort - 1, retired_at = null where id = $1", [id("oncology")]);
        await c.query("update specialties set name = $2 where id = $1", [sid, `${name} (new)`]);
      });
      expect(w.users).toEqual(NONE);
      expect(w.patients).toEqual(NONE);
      // The array still says the old name, which now matches nothing: the person holds an
      // `unsorted` specialty of that name, not the one whose name changed.
      expect(await arrayOf(uid)).toEqual([name, SPINE]);
      expect(await q("select specialty_id from user_specialties where user_id = $1 order by position", [uid])).toEqual([
        { specialty_id: unsortedSpecialtyId(name) },
        { specialty_id: id("spine") },
      ]);
      expect(await outOfStep()).toEqual([]);
    });

    test("no function of the copy holds a statement that writes users or patients", async () => {
      const functions = await q<{ proname: string; prosrc: string }>(
        "select proname, prosrc from pg_proc where proname like 'specialt%' order by proname",
      );
      expect(functions.map((f) => f.proname)).toEqual([
        "specialties_copy_patient",
        "specialties_copy_user",
        "specialties_fill_patient_row",
        "specialties_fill_user_row",
        "specialties_in_step",
        "specialties_keep_unmatched",
        "specialties_name_arrived",
        "specialties_name_arrives",
        "specialties_rebuild_holdings",
        "specialties_set_patient_rows",
        "specialties_set_user_rows",
        "specialties_space_of_user",
        "specialty_ids",
        "specialty_names",
        "specialty_unsorted_id",
      ]);
      for (const f of functions) {
        expect(`${f.proname}: ${/\b(update|insert\s+into|delete\s+from)\s+"?(users|patients)\b/i.test(f.prosrc)}`).toBe(
          `${f.proname}: false`,
        );
        // And none calls a function outside this list that could.
        const called = [...f.prosrc.matchAll(/\b([a-z_]+)\s*\(/g)].map((m) => m[1]);
        for (const name of called.filter((n) => /^(chart_|demo_|notify_|note)/.test(n))) {
          expect(`${f.proname} calls ${name}`).toBe("");
        }
      }
    });

    test("the triggers on the four tables are the copy's own and the chart rule's, and none sits on a path back", async () => {
      const triggers = await q<{ tbl: string; tgname: string; fn: string }>(
        `select c.relname as tbl, t.tgname, p.proname as fn
           from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid
          where not t.tgisinternal and c.relname = any($1::text[])
          order by 1, 2`,
        [TABLES],
      );
      expect(triggers).toEqual([
        // The chart rule's (chart_sync_scope.sql): they write sync_scope and patient_access.
        { tbl: "patient_specialties", tgname: "chart_access_patient_specialties_added", fn: "chart_access_on_patient_specialties" },
        { tbl: "patient_specialties", tgname: "chart_access_patient_specialties_moved", fn: "chart_access_on_patient_specialties_moved" },
        { tbl: "patient_specialties", tgname: "chart_access_patient_specialties_removed", fn: "chart_access_on_patient_specialties" },
        { tbl: "patient_specialties", tgname: "specialties_fill_row", fn: "specialties_fill_patient_row" },
        { tbl: "specialties", tgname: "specialties_name_arrived_insert", fn: "specialties_name_arrived" },
        { tbl: "specialties", tgname: "specialties_name_arrived_update", fn: "specialties_name_arrived" },
        { tbl: "specialties", tgname: "specialties_name_arrives", fn: "specialties_name_arrives" },
        { tbl: "user_specialties", tgname: "chart_access_user_specialties_added", fn: "chart_access_on_user_specialties" },
        { tbl: "user_specialties", tgname: "chart_access_user_specialties_moved", fn: "chart_access_on_user_specialties_moved" },
        { tbl: "user_specialties", tgname: "chart_access_user_specialties_removed", fn: "chart_access_on_user_specialties" },
        { tbl: "user_specialties", tgname: "specialties_fill_row", fn: "specialties_fill_user_row" },
      ]);
      // The chart rule's functions write its own two tables, never a person, a patient or one
      // of the four tables: no path back through them either.
      const chartRule = await q<{ proname: string; prosrc: string }>(
        `select p.proname, p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and (p.proname like 'chart_access%' or p.proname like 'chart_sync%')`,
      );
      expect(chartRule.length).toBeGreaterThan(10);
      for (const fn of chartRule) {
        const code = fn.prosrc.replace(/--[^\n]*/g, " ");
        const written = [
          ...code.matchAll(/\b(?:insert\s+into|delete\s+from)\s+"?(\w+)/gi),
          ...code.matchAll(/\bupdate\s+"?(\w+)"?\s+(?:\w+\s+)?set\b/gi),
        ].map((m) => m[1].toLowerCase());
        for (const table of written) expect(`${fn.proname}: ${table}`).toMatch(/: (sync_scope|patient_access)$/);
      }
    });
  });

  describe("beside the chart rule's triggers on the same two columns", () => {
    test("the copy's triggers sort first among those that fire after a write of a person or a patient", async () => {
      const after = await q<{ tbl: string; tgname: string }>(
        `select c.relname as tbl, t.tgname
           from pg_trigger t join pg_class c on c.oid = t.tgrelid
          where not t.tgisinternal and c.relname in ('users', 'patients') and (t.tgtype & 2) = 0
          order by c.relname, t.tgname collate "C"`,
      );
      const of = (tbl: string) => after.filter((t) => t.tbl === tbl).map((t) => t.tgname);
      expect(of("users")).toEqual([
        "a_specialties_copy_user_insert",
        "a_specialties_copy_user_update",
        "a_specialties_space_of_user",
        "chart_access_users",
        "space_of_user_rows",
      ]);
      expect(of("patients")).toEqual([
        "a_specialties_copy_patient_insert",
        "a_specialties_copy_patient_update",
        "chart_access_patients",
        "patients_notify_trigger",
      ]);
    });

    test("in one statement: the array, then the rows and with them the chart rule", async () => {
      const name = `Order of things ${tag}`;
      await c.query("begin");
      try {
        await c.query("create table specialty_order_probe (at text, tbl text, holdings int, access int)");
        await c.query(`
          create function specialty_order_probe() returns trigger language plpgsql as $$
          begin
            if TG_TABLE_NAME = 'users' then
              insert into specialty_order_probe values (TG_NAME, 'users',
                (select count(*) from user_specialties where user_id = NEW.id),
                (select count(*) from patient_access where user_id = NEW.id));
            else
              insert into specialty_order_probe values (TG_NAME, 'patients',
                (select count(*) from patient_specialties where patient_id = NEW.id),
                (select count(*) from patient_access where patient_id = NEW.id));
            end if;
            return null;
          end $$`);
        for (const table of ["users", "patients"]) {
          for (const at of ["b_probe", "z_probe"]) {
            await c.query(
              `create trigger ${at} after insert or update on ${table} for each row execute function specialty_order_probe()`,
            );
          }
        }
        const pid = await patient([name]);
        const uid = await person([name], { approved: true });
        const second = await patient([]);
        await c.query("update patients set specialties = $2::text[] where id = $1", [second, [name]]);
        const seen = await q<{ at: string; tbl: string; holdings: number; access: number }>(
          "select at, tbl, holdings, access from specialty_order_probe order by ctid",
        );
        expect(seen).toEqual([
          // The first patient: nobody holds the name yet.
          { at: "b_probe", tbl: "patients", holdings: 1, access: 0 },
          { at: "z_probe", tbl: "patients", holdings: 1, access: 0 },
          // The clinician: the chart rule runs off the row, so the chart is there as soon as the
          // copy's trigger has run (before the chart rule's own trigger on users, which sorts
          // between the two probes, finds nothing left to do).
          { at: "b_probe", tbl: "users", holdings: 1, access: 1 },
          { at: "z_probe", tbl: "users", holdings: 1, access: 1 },
          // The second patient, made without the name, then given it.
          { at: "b_probe", tbl: "patients", holdings: 0, access: 0 },
          { at: "z_probe", tbl: "patients", holdings: 0, access: 0 },
          { at: "b_probe", tbl: "patients", holdings: 1, access: 1 },
          { at: "z_probe", tbl: "patients", holdings: 1, access: 1 },
        ]);
        // The chart rule gave exactly what it says it wants.
        const held = await q("select patient_id, reason from patient_access where user_id = $1 order by 1", [uid]);
        const wanted = await q(
          "select w_patient as patient_id, w_reason as reason from chart_access_wanted($1, null) order by 1",
          [uid],
        );
        expect(held).toEqual(wanted);
        expect(held.length).toBe(2);
        expect(held.map((h) => (h as { patient_id: string }).patient_id).sort()).toEqual([pid, second].sort());
      } finally {
        await c.query("rollback");
      }
    });
  });

  describe("demo spaces: a row carries the space of its person or patient", () => {
    test("a patient in a space, a person in a space, and everyone else in none", async () => {
      const space = randomUUID();
      const pid = await patient([SPINE, `Space name ${tag}`], space);
      const uid = await person([FOOT], { space });
      const plainPatient = await patient([SPINE]);
      const plainPerson = await person([SPINE]);
      expect(await q("select distinct demo_space from patient_specialties where patient_id = $1", [pid])).toEqual([
        { demo_space: space },
      ]);
      expect(await q("select demo_space from user_specialties where user_id = $1", [uid])).toEqual([{ demo_space: space }]);
      expect(await q("select demo_space from patient_specialties where patient_id = $1", [plainPatient])).toEqual([
        { demo_space: null },
      ]);
      expect(await q("select demo_space from user_specialties where user_id = $1", [plainPerson])).toEqual([
        { demo_space: null },
      ]);
      // A specialty itself belongs to no space: the catalogue is the organization's.
      expect(await outOfStep()).toEqual([]);
    });

    test("an account given its space later takes its rows along; a write cannot choose a space", async () => {
      const space = randomUUID();
      const uid = await person([SPINE, FOOT]);
      const w = await counted(async () => {
        await c.query("update users set demo_space = $2 where id = $1", [uid, space]);
      });
      expect(w.user_specialties).toEqual({ ins: 0, upd: 2, del: 0 });
      expect(await q("select distinct demo_space from user_specialties where user_id = $1", [uid])).toEqual([
        { demo_space: space },
      ]);
      await c.query("update user_specialties set demo_space = $2 where user_id = $1", [uid, randomUUID()]);
      await c.query("update users set doctor_specialty = array_append(doctor_specialty, $2) where id = $1", [uid, HAND]);
      expect(await q("select distinct demo_space from user_specialties where user_id = $1", [uid])).toEqual([
        { demo_space: space },
      ]);
      expect(await outOfStep()).toEqual([]);
    });

    test("a row in a wrong space is named as out of step and put right (shown with the trigger switched off)", async () => {
      const space = randomUUID();
      const pid = await patient([SPINE], space);
      await c.query("begin");
      try {
        await c.query("alter table patient_specialties disable trigger specialties_fill_row");
        await c.query("update patient_specialties set demo_space = null where patient_id = $1", [pid]);
        await c.query("alter table patient_specialties enable trigger specialties_fill_row");
        expect(await outOfStep()).toEqual([{ kind: "patient", id: pid }]);
        expect(Number((await q<{ n: number }>("select specialties_rebuild_holdings() as n"))[0].n)).toBe(1);
        expect(await q("select demo_space from patient_specialties where patient_id = $1", [pid])).toEqual([
          { demo_space: space },
        ]);
        expect(await outOfStep()).toEqual([]);
      } finally {
        await c.query("rollback");
      }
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
          where schemaname = 'public' and tablename = any($1::text[])`,
        [TABLES],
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
