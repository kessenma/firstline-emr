// The chart rule on the specialty tables, against a real Postgres
// (db/migrations/chart_sync_scope.sql and account_words.sql; plan:
// docs/features/specialties-and-demo-entry, phase G4).
//
// What it holds:
//   * the rule that reads user_specialties and patient_specialties gives every account the
//     charts the rule that read the two name columns gave. The old rule is not copied here: it
//     is taken from the released migration that last applied it (0090) and installed under
//     another name, so the two run side by side on the same rows;
//   * "names overlap" equals "rows overlap" for every pair of person and patient, on the seed
//     and on generated names chosen to be awkward;
//   * with the chart rule's triggers on the two holdings tables, sync_scope and patient_access
//     are right when the statement that wrote the names ends, a write that leaves the names the
//     same runs nothing, and a pair that keeps its chart keeps its row;
//   * the one deliberate change (D23): a stored account word that is neither a clinician's nor
//     triage gets no chart, in the three places that ask;
//   * the two word helpers: both clinician words, their volatility, and that nothing is built
//     on them.
//
// Runs only when CHART_RULE_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. A throwaway copy
// only: it adds two words to the account_type enum of that copy (a word cannot be taken out of
// an enum again), and made-up people and patients, which it removes.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { CLINICIAN, CLINICIAN_WORDS, TRIAGE } from "@firstline/shared/user";

const url = process.env.CHART_RULE_TEST_DATABASE_URL;
const MIGRATIONS = join(import.meta.dir, "..", "..", "db", "migrations");

/** The word the same accounts are stored under after the rename, and a word nobody knows. */
const RENAMED = "Clinician";
const UNKNOWN = "Coordinator";

/**
 * The rule as it read the two name columns: the two functions of the released migration that
 * last applied chart_sync_scope.sql before this phase, under other names.
 */
function namesRuleSql(): string {
  const released = readFileSync(join(MIGRATIONS, "0090_demo_spaces.sql"), "utf8");
  const take = (start: string) => {
    const from = released.indexOf(start);
    if (from < 0) throw new Error(`not in the released migration: ${start}`);
    return released.slice(from, released.indexOf("$$;", from) + 3);
  };
  const scope = take("CREATE OR REPLACE FUNCTION chart_sync_scope_for(p_user uuid)");
  const wanted = take("CREATE OR REPLACE FUNCTION chart_access_wanted(p_user uuid, p_patient uuid)");
  if (!wanted.includes("unnest(coalesce(p.specialties") || !scope.includes(`u.account_type::text <> '${CLINICIAN}'`)) {
    throw new Error("the released migration does not hold the rule on names");
  }
  return [
    scope.replace("chart_sync_scope_for(", "names_rule_scope_for("),
    wanted.replace("chart_access_wanted(", "names_rule_wanted("),
  ].join("\n");
}

/** Names overlap, as the rule on names compared them, and rows overlap, for every pair. */
const PAIRS = `
  select count(*)::int as pairs,
         count(*) filter (where by_names)::int as by_names,
         count(*) filter (where by_rows)::int as by_rows,
         count(*) filter (where by_names is distinct from by_rows)::int as differ
    from (
      select exists (
               select 1
                 from unnest(coalesce(u.doctor_specialty, '{}'::text[])) a,
                      unnest(coalesce(p.specialties, '{}'::text[])) b
                where btrim(a, E' \\t\\r\\n') <> ''
                  and lower(btrim(a, E' \\t\\r\\n')) = lower(btrim(b, E' \\t\\r\\n'))
             ) as by_names,
             exists (
               select 1 from user_specialties us
                 join patient_specialties ps on ps.specialty_id = us.specialty_id
                where us.user_id = u.id and ps.patient_id = p.id
             ) as by_rows
        from users u cross join patients p
    ) x`;

/** Rows the two rules disagree on (either way), and accounts whose scope they disagree on. */
const RULES = `
  select (select count(*) from (
            select * from names_rule_wanted(null, null) except select * from chart_access_wanted(null, null)
          ) a)::int as only_names,
         (select count(*) from (
            select * from chart_access_wanted(null, null) except select * from names_rule_wanted(null, null)
          ) b)::int as only_rows,
         (select count(*) from users u
           where names_rule_scope_for(u.id) is distinct from chart_sync_scope_for(u.id))::int as scopes`;

/** Rows of the two tables that are not what the rule asks for now. */
const OFF = `
  select (select count(*) from (
            select w_user, w_patient, w_reason, w_until from chart_access_wanted(null, null)
            except select user_id, patient_id, reason, look_until from patient_access
          ) a)::int
       + (select count(*) from (
            select user_id, patient_id, reason, look_until from patient_access
            except select w_user, w_patient, w_reason, w_until from chart_access_wanted(null, null)
          ) b)::int
       + (select count(*) from users u full join sync_scope s on s.user_id = u.id
           where chart_sync_scope_for(u.id) is distinct from s.scope)::int as off`;

describe.skipIf(!url)("the chart rule on the specialty tables, on a scratch database", () => {
  let c: Client;
  const tag = randomUUID().slice(0, 8);
  const people: string[] = [];
  const patientIds: string[] = [];

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []): Promise<T[]> =>
    (await c.query(text, values)).rows as T[];
  const one = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) => (await q<T>(text, values))[0];

  type Who = { type?: string; approved?: boolean | null; admin?: boolean; space?: string | null };
  async function person(names: (string | null)[] | null, who: Who = {}): Promise<string> {
    const uid = randomUUID();
    await c.query(
      `insert into users (id, email, first_name, last_name, account_type, doctor_specialty, demo_space, authorized)
       values ($1, $2, 'Test', 'Person', $3::account_type, $4::text[], $5, $6)`,
      [
        uid,
        `rule-${tag}-${uid.slice(0, 8)}@example.test`,
        who.type ?? CLINICIAN,
        names,
        who.space ?? null,
        who.approved === undefined ? true : who.approved,
      ],
    );
    if (who.admin) {
      await c.query(
        "insert into admins (user_id, first_name, last_name, email) values ($1, 'Test', 'Person', $2)",
        [uid, `rule-${tag}-${uid.slice(0, 8)}@example.test`],
      );
    }
    people.push(uid);
    return uid;
  }
  async function patient(names: (string | null)[] | null, space: string | null = null): Promise<string> {
    const pid = randomUUID();
    await c.query(
      `insert into patients (id, first_name, last_name, specialties, demo_space)
       values ($1, 'Test', $2, $3::text[], $4)`,
      [pid, `Rule ${tag}`, names, space],
    );
    patientIds.push(pid);
    return pid;
  }

  const held = async (uid: string, pid: string) =>
    (await one<{ reason: string }>("select reason from patient_access where user_id = $1 and patient_id = $2", [uid, pid]))
      ?.reason ?? null;
  const heldBy = async (uid: string) =>
    (await q<{ patient_id: string }>("select patient_id from patient_access where user_id = $1 order by 1", [uid])).map(
      (r) => r.patient_id,
    );
  const scopeOf = async (uid: string) =>
    (await one<{ scope: string }>("select scope from sync_scope where user_id = $1", [uid]))?.scope ?? null;
  const off = async () => (await one<{ off: number }>(OFF)).off;
  const pairs = () => one<{ pairs: number; by_names: number; by_rows: number; differ: number }>(PAIRS);
  const rules = () => one<{ only_names: number; only_rows: number; scopes: number }>(RULES);
  const AGREE = { only_names: 0, only_rows: 0, scopes: 0 };

  /**
   * Runs `fn` in one transaction and answers how often the chart rule ran in it (calls of
   * chart_access_refresh, counted by Postgres), after checking both tables are right.
   */
  async function passes(fn: () => Promise<void>): Promise<number> {
    await c.query("begin");
    try {
      await c.query("set local track_functions = 'pl'");
      const calls = async () =>
        Number(
          (
            await one<{ n: string }>(
              "select coalesce(sum(calls), 0) as n from pg_stat_xact_user_functions where funcname = 'chart_access_refresh'",
            )
          ).n,
        );
      const before = await calls();
      await fn();
      const after = await calls();
      // Right before the transaction ends: nothing is left for a later statement or the commit.
      expect(await off()).toBe(0);
      await c.query("commit");
      return after - before;
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
  }

  beforeAll(async () => {
    c = new Client({ connectionString: url });
    await c.connect();
    // Outside a transaction: a new enum word can be used only after it is committed.
    await c.query(`alter type account_type add value if not exists '${RENAMED}'`);
    await c.query(`alter type account_type add value if not exists '${UNKNOWN}'`);
    await c.query(namesRuleSql());
  });

  afterAll(async () => {
    if (!c) return;
    await c.query("rollback").catch(() => {});
    await c.query("delete from patients where id = any($1::uuid[])", [patientIds]);
    await c.query("delete from users where id = any($1::uuid[])", [people]);
    await c.query("delete from specialties where key like 'unsorted:%' and name like $1", [`%${tag}%`]);
    await c.query("drop function if exists names_rule_wanted(uuid, uuid), names_rule_scope_for(uuid)");
    await c.end();
  });

  describe("every account holds the charts it held", () => {
    test("on the seed: the rule on rows and the rule on names give the same rows and the same scopes", async () => {
      expect((await one<{ n: number }>("select count(*)::int as n from specialties_in_step()")).n).toBe(0);
      expect(await rules()).toEqual(AGREE);
      expect(await off()).toBe(0);
      const seeded = await one<{ rows: number; by_specialty: number }>(
        `select count(*)::int as rows, count(*) filter (where w_reason = 'specialty')::int as by_specialty
           from chart_access_wanted(null, null)`,
      );
      expect(seeded.by_specialty).toBeGreaterThan(3);
      expect(seeded.rows).toBeGreaterThan(seeded.by_specialty);
    });

    test("on the seed: names overlap equals rows overlap for every pair of person and patient", async () => {
      const seen = await pairs();
      expect(seen.differ).toBe(0);
      expect(seen.by_names).toBe(seen.by_rows);
      expect(seen.by_names).toBeGreaterThan(5);
      expect(seen.pairs).toBeGreaterThan(100);
    });

    test("the comparison bites: with the helper answering false, then true, for everyone, the two rules differ", async () => {
      for (const answer of ["false", "true"]) {
        await c.query("begin");
        try {
          await c.query(
            `create or replace function account_is_clinician(p_account_type text) returns boolean
             language sql stable as $$ select ${answer} $$`,
          );
          const seen = await rules();
          expect(seen.only_names + seen.only_rows).toBeGreaterThan(0);
        } finally {
          await c.query("rollback");
        }
      }
      expect(await rules()).toEqual(AGREE);
    });
  });

  describe("generated names, chosen to be awkward", () => {
    // Every way a name was seen or could be written: case, outer and inner white space, `&`,
    // quotes, a backslash, pattern characters, empty and blank text, other white space that is
    // not trimmed, letters outside ASCII, a long one.
    const long = `Long ${"name ".repeat(700)}`;
    const POOL: (string | null)[] = [
      "Spine", "spine", " Spine ", "\tSPINE\r\n", "Foot & Ankle", "foot & ankle", "FOOT & ANKLE ",
      "Foot  &  Ankle", "Foot &amp; Ankle", "Foot and Ankle", "O'Brien's clinic", "o'brien's CLINIC",
      'Say "ah"', 'say "AH"', "back\\slash", "100%", "under_score", "a,b", "{curly}", "NULL", "null",
      "", " ", "\t", "\n \r", null,
      "Spine\u00a0", "\u00a0Spine", "Spine\u000b", "Spi ne",
      "École", "ÉCOLE", "école", "Straße", "STRASSE", "İstanbul", "istanbul", "ıstanbul",
      long, long.toUpperCase(), `${long} 2`,
      `Made up ${tag}`, `made UP ${tag} `, `Made up ${tag} too`,
    ];
    // A fixed sequence, so a failure can be run again.
    let seed = 20261222;
    const next = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const names = (): (string | null)[] | null => {
      const kind = next(12);
      if (kind === 0) return null;
      if (kind === 1) return [];
      const list = Array.from({ length: 1 + next(4) }, () => POOL[next(POOL.length)]);
      if (kind === 2) list.push(list[0]); // the same name twice
      return list;
    };
    const spaces = [null, null, null, randomUUID(), randomUUID()];
    const made = { people: 0, patients: 0 };

    test("70 people and 300 patients are written, through the same columns as always", async () => {
      await c.query("begin");
      try {
        for (let i = 0; i < 300; i++) {
          await patient(names(), spaces[next(spaces.length)]);
          made.patients++;
        }
        for (let i = 0; i < 70; i++) {
          const kind = next(10);
          await person(names(), {
            type: kind === 0 ? TRIAGE : CLINICIAN,
            approved: kind === 1 ? null : kind === 2 ? false : true,
            admin: kind === 3,
            space: spaces[next(spaces.length)],
          });
          made.people++;
        }
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
      expect(made).toEqual({ people: 70, patients: 300 });
      expect((await one<{ n: number }>("select count(*)::int as n from specialties_in_step()")).n).toBe(0);
    });

    test("names overlap equals rows overlap for every pair", async () => {
      const seen = await pairs();
      expect(seen.differ).toBe(0);
      expect(seen.pairs).toBeGreaterThan(70 * 300);
      // Enough of them overlap, and enough do not, for the comparison to mean something.
      expect(seen.by_rows).toBeGreaterThan(1000);
      expect(seen.pairs - seen.by_rows).toBeGreaterThan(1000);
    });

    test("the two rules give the same rows and scopes, and both tables hold exactly those", async () => {
      expect(await rules()).toEqual(AGREE);
      expect(await off()).toBe(0);
      const by = await q<{ reason: string; n: number }>(
        `select reason, count(*)::int as n from patient_access
          where user_id = any($1::uuid[]) group by 1 order by 1`,
        [people],
      );
      expect(by.map((r) => r.reason)).toEqual(["space", "specialty"]);
      expect(by.find((r) => r.reason === "specialty")!.n).toBeGreaterThan(200);
    });

    test("after every one of them is written again with other names: the same", async () => {
      await c.query("begin");
      try {
        for (const pid of patientIds) await c.query("update patients set specialties = $2::text[] where id = $1", [pid, names()]);
        for (const uid of people) await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, names()]);
        expect(await off()).toBe(0);
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
      expect((await pairs()).differ).toBe(0);
      expect(await rules()).toEqual(AGREE);
      expect(await off()).toBe(0);
    });
  });

  // One test per row of the table in the plan's notes under G4: where matching names and
  // matching rows could differ.
  describe("where names and rows could differ", () => {
    /** A clinician and a patient with these names: do they match, by names, by rows, in the table? */
    async function match(mine: (string | null)[] | null, theirs: (string | null)[] | null, space: [string | null, string | null] = [null, null]) {
      const uid = await person(mine, { space: space[0] });
      const pid = await patient(theirs, space[1]);
      const byNames = (await one<{ n: number }>("select count(*)::int as n from names_rule_wanted($1, $2)", [uid, pid])).n === 1;
      const byRows = (await one<{ n: number }>("select count(*)::int as n from chart_access_wanted($1, $2)", [uid, pid])).n === 1;
      const inTable = (await held(uid, pid)) === "specialty";
      expect([byRows, inTable]).toEqual([byNames, byNames]);
      return byNames;
    }

    test("case and outer white space (space, tab, line ends) are ignored by both", async () => {
      expect(await match(["spine"], [" SPINE\t\r\n"])).toBe(true);
      expect(await match([`\n made up ${tag} a`], [`MADE UP ${tag} A  `])).toBe(true);
    });

    test("everything inside a name counts for both: inner spaces, `&`, quotes, a backslash, pattern characters", async () => {
      expect(await match(["Foot & Ankle"], ["foot & ankle"])).toBe(true);
      expect(await match(["Foot & Ankle"], ["Foot  &  Ankle"])).toBe(false);
      expect(await match(["Foot & Ankle"], ["Foot &amp; Ankle"])).toBe(false);
      expect(await match([`O'Brien ${tag}`], [`o'brien ${tag}`])).toBe(true);
      expect(await match([`Say "ah" ${tag}`], [`say 'ah' ${tag}`])).toBe(false);
      expect(await match([`back\\slash ${tag}`], [`BACK\\SLASH ${tag}`])).toBe(true);
      expect(await match([`100% ${tag}`], [`100_ ${tag}`])).toBe(false);
      expect(await match([`a_b ${tag}`], [`axb ${tag}`])).toBe(false);
    });

    test("white space that is not trimmed (a no-break space, a vertical tab) makes another name for both", async () => {
      expect(await match(["Spine\u00a0"], ["Spine"])).toBe(false);
      expect(await match(["Spine\u000b"], ["Spine"])).toBe(false);
      expect(await match(["\u00a0Spine"], ["\u00a0spine"])).toBe(true);
    });

    test("an empty or blank name matches nothing, not even another blank", async () => {
      expect(await match([""], [""])).toBe(false);
      expect(await match([" ", "\t"], ["", " \r\n"])).toBe(false);
      expect(await match(["", "Spine"], [" ", "spine"])).toBe(true);
    });

    test("no list, an empty list and a missing element match nothing", async () => {
      expect(await match(null, ["Spine"])).toBe(false);
      expect(await match(["Spine"], null)).toBe(false);
      expect(await match([], [])).toBe(false);
      expect(await match(null, null)).toBe(false);
      expect(await match([null], [null])).toBe(false);
      expect(await match([null, "Spine"], ["spine", null])).toBe(true);
    });

    test("a name given twice, in one spelling or two, is one name for both", async () => {
      expect(await match(["Spine", "Spine", " spine"], ["SPINE", "Foot & Ankle", "spine "])).toBe(true);
      const uid = people[people.length - 1];
      expect((await one<{ n: number }>("select count(*)::int as n from user_specialties where user_id = $1", [uid])).n).toBe(1);
      expect(await match(["Spine", "Spine"], ["Foot & Ankle", "Foot & Ankle"])).toBe(false);
    });

    test("a name that matches no specialty of the catalogue matches as it did: its `unsorted` specialty is retired, and still held", async () => {
      const name = `Nobody's specialty ${tag}`;
      expect(await match([name], [`  ${name.toUpperCase()}`, "Spine"])).toBe(true);
      expect(
        await one("select s.retired_at is not null as retired, f.key from specialties s join specialty_fields f on f.id = s.field_id where s.name = $1", [name]),
      ).toEqual({ retired: true, key: "unsorted" });
    });

    test("letters outside ASCII: both lower them the same way, whatever this database's locale says", async () => {
      for (const [a, b] of [["École", "ÉCOLE"], ["Straße", "STRASSE"], ["İstanbul", "istanbul"], ["ıstanbul", "ISTANBUL"]]) {
        const same = (await one<{ same: boolean }>("select lower($1::text) = lower($2::text) as same", [`${a} ${tag}`, `${b} ${tag}`])).same;
        expect(await match([`${a} ${tag}`], [`${b} ${tag}`])).toBe(same);
      }
    });

    test("a very long name", async () => {
      // As long as a patient can hold: a longer one is refused by the patient list's own
      // notice (pg_notify carries the names and takes 8000 bytes), before and after this phase.
      const long = `Long ${tag} ${"name ".repeat(1200)}`;
      expect(long.length).toBeGreaterThan(6000);
      expect(await match([long], [` ${long.toUpperCase()}`])).toBe(true);
      expect(await match([long], [`${long}2`])).toBe(false);
    });

    test("the same name on a person and a patient of different demo spaces matches for neither", async () => {
      const [a, b] = [randomUUID(), randomUUID()];
      expect(await match(["Spine"], ["Spine"], [a, b])).toBe(false);
      expect(await match(["Spine"], ["Spine"], [a, null])).toBe(false);
      expect(await match(["Spine"], ["Spine"], [null, b])).toBe(false);
      expect(await match(["Spine"], ["Spine"], [a, a])).toBe(true);
    });

    test("rows written by hand, not by the copy: only then do the two differ; the database names them and puts them right", async () => {
      const uid = await person(["Spine"]);
      const pid = await patient(["Foot & Ankle"]);
      expect(await held(uid, pid)).toBeNull();
      await c.query("begin");
      try {
        // What nothing does before the cutover: a row of a holdings table written directly.
        await c.query(
          `insert into patient_specialties (patient_id, specialty_id, position)
           select $1, s.id, 5 from specialties s where s.key = 'spine'`,
          [pid],
        );
        // The rule reads the rows, and its trigger on them ran in that statement.
        expect(await held(uid, pid)).toBe("specialty");
        expect((await one<{ n: number }>("select count(*)::int as n from names_rule_wanted($1, $2)", [uid, pid])).n).toBe(0);
        expect(await q("select kind, id from specialties_in_step() where id = $1", [pid])).toEqual([{ kind: "patient", id: pid }]);
        await c.query("select specialties_rebuild_holdings()");
        expect(await held(uid, pid)).toBeNull();
        expect(await off()).toBe(0);
      } finally {
        await c.query("rollback");
      }
    });

    test("after all of these: still the same rows and scopes by both rules", async () => {
      expect((await pairs()).differ).toBe(0);
      expect(await rules()).toEqual(AGREE);
      expect(await off()).toBe(0);
    });
  });

  describe("the chart rule runs off the two holdings tables", () => {
    test("its triggers, and that none of them reads the names any more", async () => {
      const triggers = await q<{ tbl: string; tgname: string; each_row: boolean; fn: string }>(
        `select c.relname as tbl, t.tgname, (t.tgtype & 1) = 1 as each_row, p.proname as fn
           from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid
          where not t.tgisinternal and p.proname like 'chart_access_on_%'
            and c.relname in ('users', 'patients', 'user_specialties', 'patient_specialties')
          order by 1, 2`,
      );
      expect(triggers).toEqual([
        { tbl: "patient_specialties", tgname: "chart_access_patient_specialties_added", each_row: false, fn: "chart_access_on_patient_specialties" },
        { tbl: "patient_specialties", tgname: "chart_access_patient_specialties_moved", each_row: true, fn: "chart_access_on_patient_specialties_moved" },
        { tbl: "patient_specialties", tgname: "chart_access_patient_specialties_removed", each_row: false, fn: "chart_access_on_patient_specialties" },
        { tbl: "patients", tgname: "chart_access_patients", each_row: true, fn: "chart_access_on_patients" },
        { tbl: "user_specialties", tgname: "chart_access_user_specialties_added", each_row: false, fn: "chart_access_on_user_specialties" },
        { tbl: "user_specialties", tgname: "chart_access_user_specialties_moved", each_row: true, fn: "chart_access_on_user_specialties_moved" },
        { tbl: "user_specialties", tgname: "chart_access_user_specialties_removed", each_row: false, fn: "chart_access_on_user_specialties" },
        { tbl: "users", tgname: "chart_access_users", each_row: true, fn: "chart_access_on_users" },
      ]);
      // The columns whose write fires the two that stayed on users and patients.
      const columns = await q<{ tgname: string; cols: string[] }>(
        `select t.tgname, array(select a.attname::text from unnest(t.tgattr::int2[]) k
                                  join pg_attribute a on a.attrelid = t.tgrelid and a.attnum = k order by 1) as cols
           from pg_trigger t where t.tgname in ('chart_access_users', 'chart_access_patients') order by 1`,
      );
      expect(columns).toEqual([
        { tgname: "chart_access_patients", cols: ["care_team"] },
        { tgname: "chart_access_users", cols: ["account_type", "authorized", "demo_space", "email"] },
      ]);
      // No function of the chart rule names either column of names.
      const naming = await q(
        `select proname from pg_proc
          where (proname like 'chart_access%' or proname like 'chart_sync%')
            and prosrc ~ '(doctor_specialty|[a-z]\\.specialties\\M|unnest)'`,
      );
      expect(naming).toEqual([]);
    });

    test("how often it runs for one write of names: once per statement of the copy that wrote a row", async () => {
      const [A, B, C] = [`A ${tag}`, `B ${tag}`, `C ${tag}`];
      const uid = await person([A]);
      const stays = await patient([A, B]);
      const comes = await patient([C]);
      const setPerson = (names: string[]) => c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, names]);
      const setPatient = (pid: string, names: string[]) => c.query("update patients set specialties = $2::text[] where id = $1", [pid, names]);
      expect(await heldBy(uid)).toEqual([stays]);

      // One more name: one pass (the new row). The chart comes with it.
      expect(await passes(async () => void (await setPerson([A, C])))).toBe(1);
      expect(await heldBy(uid)).toEqual([stays, comes].sort());
      // A name fewer: one pass (the row removed).
      expect(await passes(async () => void (await setPerson([A])))).toBe(1);
      expect(await heldBy(uid)).toEqual([stays]);
      // One name for another: two passes (new rows, then the ones no longer named).
      expect(await passes(async () => void (await setPerson([B])))).toBe(2);
      expect(await heldBy(uid)).toEqual([stays]);
      // The same for a patient.
      expect(await passes(async () => void (await setPatient(comes, [C, B])))).toBe(1);
      expect(await heldBy(uid)).toEqual([stays, comes].sort());
      expect(await passes(async () => void (await setPatient(comes, [A.toUpperCase()])))).toBe(2);
      expect(await heldBy(uid)).toEqual([stays]);
    });

    test("a write that leaves the names the same runs nothing", async () => {
      const uid = await person(["Spine", "Foot & Ankle"]);
      const pid = await patient(["Foot & Ankle", "Orthopedic Trauma"]);
      const same: [string, unknown[]][] = [
        ["update users set doctor_specialty = $2::text[] where id = $1", [uid, ["Spine", "Foot & Ankle"]]],
        ["update users set doctor_specialty = $2::text[] where id = $1", [uid, [" spine", "FOOT & ANKLE\t", ""]]],
        // The same names in another order: the rows change their place, no chart changes.
        ["update users set doctor_specialty = $2::text[] where id = $1", [uid, ["Foot & Ankle", "Spine", "spine"]]],
        ["update users set first_name = 'Still' where id = $1", [uid]],
        ["update patients set specialties = $2::text[] where id = $1", [pid, ["orthopedic trauma", "Foot & Ankle"]]],
        ["update patients set first_name = 'Still' where id = $1", [pid]],
      ];
      for (const [text, values] of same) {
        expect(await passes(async () => void (await c.query(text, values)))).toBe(0);
      }
      expect(await held(uid, pid)).toBe("specialty");
    });

    test("a pair that keeps its chart through another specialty keeps its row: nothing is taken away and given back", async () => {
      const uid = await person(["Spine"]);
      const pid = await patient(["Spine", "Foot & Ankle"]);
      const row = () => one("select id, xmin::text, updated_at from patient_access where user_id = $1 and patient_id = $2", [uid, pid]);
      const before = await row();
      expect(before).toBeTruthy();
      await c.query("update users set doctor_specialty = array['Foot & Ankle'] where id = $1", [uid]);
      expect(await row()).toEqual(before);
      await c.query("update patients set specialties = array['Orthopedic Trauma', 'Foot & Ankle'] where id = $1", [pid]);
      expect(await row()).toEqual(before);
      await c.query("update users set doctor_specialty = array['Orthopedic Trauma', 'Spine'] where id = $1", [uid]);
      expect(await row()).toEqual(before);
      // And when the last shared name goes, the row goes.
      await c.query("update patients set specialties = array['Foot & Ankle'] where id = $1", [pid]);
      expect(await row()).toBeUndefined();
    });

    test("a new clinician and a new patient: their rows are there when the statement that made them ends", async () => {
      let uid = "";
      let pid = "";
      // The row's own pass, and the pass every new person or patient gets.
      expect(await passes(async () => void (pid = await patient([`First of its kind ${tag}`, "Spine"])))).toBe(2);
      expect(await passes(async () => void (uid = await person([`first OF its kind ${tag}`])))).toBe(2);
      expect(await held(uid, pid)).toBe("specialty");
      // Without names: the one pass they always got.
      expect(await passes(async () => void (await patient([])))).toBe(1);
      expect(await passes(async () => void (await person(null)))).toBe(1);
    });

    test("one statement over 300 patients: right when it ends, one or two passes per patient", async () => {
      const uid = await person([`Bulk ${tag}`]);
      const group = `Bulk ${tag}`;
      await c.query("begin");
      for (let i = 0; i < 300; i++) {
        const pid = randomUUID();
        await c.query("insert into patients (id, first_name, last_name, specialties) values ($1, 'Test', $2, array['Spine'])", [pid, group]);
        patientIds.push(pid);
      }
      await c.query("commit");
      expect((await heldBy(uid)).length).toBe(0);
      expect(
        await passes(async () => void (await c.query("update patients set specialties = array_append(specialties, $2) where last_name = $1", [group, `bulk ${tag} `]))),
      ).toBe(300);
      expect((await heldBy(uid)).length).toBe(300);
      expect(
        await passes(async () => void (await c.query("update patients set specialties = array['Foot & Ankle'] where last_name = $1", [group]))),
      ).toBe(600);
      expect((await heldBy(uid)).length).toBe(0);
      // 900 single-row statements and two 300-row updates: well past bun's 5 s default on a busy
      // machine or a CI runner, which then also leaves the next test waiting on this transaction.
    }, 30_000);

    test("a writer that holds the chart rule back for its transaction (the demo's copy and reset) is obeyed", async () => {
      const [A, B] = [`Held back ${tag}`, `Held back too ${tag}`];
      const uid = await person([A]);
      const pid = await patient([B]);
      await c.query("begin");
      try {
        await c.query("select set_config('firstline.chart_access_deferred', 'on', true)");
        await c.query("update patients set specialties = $2::text[] where id = $1", [pid, [A]]);
        await c.query("update users set doctor_specialty = $2::text[] where id = $1", [uid, [A, B]]);
        expect(await held(uid, pid)).toBeNull();
        await c.query("select set_config('firstline.chart_access_deferred', 'off', true)");
        await c.query("select chart_access_refresh($1, null)", [uid]);
        expect(await held(uid, pid)).toBe("specialty");
        expect(await off()).toBe(0);
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
    });

    test("rows written without the copy (as the server will after the cutover) are followed the same way", async () => {
      const uid = await person([]);
      const other = await person([]);
      const pid = await patient([]);
      const spine = (await one<{ id: string }>("select id from specialties where key = 'spine'")).id;
      const foot = (await one<{ id: string }>("select id from specialties where key = 'foot_and_ankle'")).id;
      await c.query("begin");
      try {
        await c.query("insert into patient_specialties (patient_id, specialty_id) values ($1, $2)", [pid, spine]);
        await c.query("insert into user_specialties (user_id, specialty_id) values ($1, $2), ($1, $3)", [uid, spine, foot]);
        expect(await held(uid, pid)).toBe("specialty");
        // A row moved to another specialty, then to another person, then removed.
        await c.query("update patient_specialties set specialty_id = $2 where patient_id = $1", [pid, foot]);
        expect(await held(uid, pid)).toBe("specialty");
        await c.query("delete from user_specialties where user_id = $1 and specialty_id = $2", [uid, foot]);
        expect(await held(uid, pid)).toBeNull();
        await c.query("update user_specialties set specialty_id = $2 where user_id = $1", [uid, foot]);
        expect(await held(uid, pid)).toBe("specialty");
        await c.query("update user_specialties set user_id = $2 where user_id = $1", [uid, other]);
        expect([await held(uid, pid), await held(other, pid)]).toEqual([null, "specialty"]);
        await c.query("delete from patient_specialties where patient_id = $1", [pid]);
        expect(await held(other, pid)).toBeNull();
      } finally {
        await c.query("rollback");
      }
    });

    test("a person or a patient removed takes their charts along, as before", async () => {
      const uid = await person(["Spine"]);
      const pid = await patient(["Spine"]);
      expect(await held(uid, pid)).toBe("specialty");
      await c.query("delete from patients where id = $1", [pid]);
      expect(await heldBy(uid)).not.toContain(pid);
      await c.query("delete from users where id = $1", [uid]);
      expect((await one<{ n: number }>("select count(*)::int as n from patient_access where user_id = $1", [uid])).n).toBe(0);
      expect((await one<{ n: number }>("select count(*)::int as n from sync_scope where user_id = $1", [uid])).n).toBe(0);
      expect(await off()).toBe(0);
    });
  });

  describe("an account word that is neither a clinician's nor triage gets no chart (D23)", () => {
    test("place one, the scope: not `all`; an admin of any word still gets every chart", async () => {
      const unknown = await person([], { type: UNKNOWN });
      const unknownAdmin = await person([], { type: UNKNOWN, admin: true });
      const waiting = await person([], { type: UNKNOWN, approved: null });
      expect(await scopeOf(unknown)).toBe("chart");
      expect(await scopeOf(unknownAdmin)).toBe("all");
      expect(await scopeOf(waiting)).toBeNull();
      // The one place the two rules part: the rule on names read every word but one as triage.
      expect((await one<{ s: string }>("select names_rule_scope_for($1) as s", [unknown])).s).toBe("all");
      expect((await one<{ s: string }>("select chart_sync_scope_for($1) as s", [unknown])).s).toBe("chart");
      // The words in use are as they were.
      expect(await scopeOf(await person([], { type: TRIAGE }))).toBe("all");
      expect(await scopeOf(await person([], { type: CLINICIAN }))).toBe("chart");
      expect(await scopeOf(await person([], { type: CLINICIAN, admin: true }))).toBe("all");
    });

    test("place two, a clinician's charts: none, whatever would give a clinician one", async () => {
      const name = `Held by all three ${tag}`;
      const pid = await patient([name]);
      const unknown = await person([name], { type: UNKNOWN });
      const clinician = await person([name], { type: CLINICIAN });
      for (const uid of [unknown, clinician]) {
        await c.query("insert into patient_care_team (patient_id, user_id, role, is_lead) values ($1, $2, 'surgeon', false)", [pid, uid]);
        await c.query(
          "insert into chart_access_grants (user_id, patient_id, reason, expires_at) values ($1, $2, 'test', now() + interval '1 hour')",
          [uid, pid],
        );
      }
      expect(await heldBy(clinician)).toEqual([pid]);
      expect(await heldBy(unknown)).toEqual([]);
      expect(await scopeOf(unknown)).toBe("chart");
      expect(await off()).toBe(0);
    });

    test("place three, a demo visitor's own account: every chart of its space only for triage or an admin", async () => {
      const space = randomUUID();
      const mine = [await patient(["Spine"], space), await patient([], space)].sort();
      await patient(["Spine"], randomUUID());
      const unknown = await person([], { type: UNKNOWN, space });
      const unknownAdmin = await person([], { type: UNKNOWN, space, admin: true });
      const triage = await person([], { type: TRIAGE, space });
      const clinician = await person(["Spine"], { type: CLINICIAN, space });
      expect(await heldBy(unknown)).toEqual([]);
      expect(await heldBy(unknownAdmin)).toEqual(mine);
      expect(await heldBy(triage)).toEqual(mine);
      expect((await heldBy(clinician)).length).toBe(1);
      // A visitor's account never gets the shared buckets, whatever its word.
      for (const uid of [unknown, unknownAdmin, triage, clinician]) expect(await scopeOf(uid)).toBe("chart");
      expect(await off()).toBe(0);
    });

    test("nobody stored today is touched: no account carries such a word, on the seed or among the people made here", async () => {
      const words = await q<{ word: string }>(
        "select distinct account_type::text as word from users where id <> all($1::uuid[]) order by 1",
        [people],
      );
      expect(words.map((w) => w.word)).toEqual([CLINICIAN, TRIAGE]);
      // And for those two words the rules agree on every account (the people of this file with
      // the unknown word are the only difference).
      const differing = await q<{ word: string }>(
        `select distinct u.account_type::text as word from users u
          where names_rule_scope_for(u.id) is distinct from chart_sync_scope_for(u.id)`,
      );
      expect(differing.map((w) => w.word)).toEqual([UNKNOWN]);
    });
  });

  describe("the two word helpers (account_words.sql)", () => {
    test("a clinician is today's word or `Clinician`, spelled exactly; every chart goes to triage and to admins", async () => {
      const is = async (word: string | null) => (await one<{ a: boolean }>("select account_is_clinician($1) as a", [word])).a;
      expect([await is(CLINICIAN), await is(RENAMED)]).toEqual([true, true]);
      for (const word of [TRIAGE, UNKNOWN, "doctor", "DOCTOR", " Doctor", "Doctors", "", null]) expect(await is(word)).toBe(false);
      const every = async (word: string | null, admin: boolean | null) =>
        (await one<{ a: boolean }>("select account_gets_every_chart($1, $2) as a", [word, admin])).a;
      expect(await every(TRIAGE, false)).toBe(true);
      for (const word of [CLINICIAN, RENAMED, UNKNOWN, "triage", "", null]) {
        expect(await every(word, false)).toBe(false);
        expect(await every(word, null)).toBe(false);
        expect(await every(word, true)).toBe(true);
      }
    });

    test("an account stored as `Clinician`, a word the enum of a released server does not have, is a clinician", async () => {
      const name = `Renamed ${tag}`;
      const pid = await patient([name]);
      const other = await patient(["Spine"]);
      const renamed = await person([name], { type: RENAMED });
      const twin = await person([name], { type: CLINICIAN });
      expect(await heldBy(renamed)).toEqual([pid]);
      expect(await heldBy(renamed)).toEqual(await heldBy(twin));
      expect(await scopeOf(renamed)).toBe("chart");
      expect(await scopeOf(await person([], { type: RENAMED, admin: true }))).toBe("all");
      expect(await heldBy(renamed)).not.toContain(other);
      // The released enum has neither new word: the helpers compare text, so nothing is refused.
      const released = readFileSync(join(MIGRATIONS, "..", "baseline", "schema.sql"), "utf8");
      expect(released).toContain(`CREATE TYPE "public"."account_type" AS ENUM('${CLINICIAN}', '${TRIAGE}');`);
    });

    test("they are STABLE and written in SQL, and nothing stored is built on their answer", async () => {
      const fns = await q<{ proname: string; provolatile: string; prolang: string }>(
        `select p.proname, p.provolatile, l.lanname as prolang from pg_proc p join pg_language l on l.oid = p.prolang
          where p.proname in ('account_is_clinician', 'account_gets_every_chart') order by 1`,
      );
      expect(fns).toEqual([
        { proname: "account_gets_every_chart", provolatile: "s", prolang: "sql" },
        { proname: "account_is_clinician", provolatile: "s", prolang: "sql" },
      ]);
      // No index, stored column, column default, constraint, view or policy depends on them:
      // nothing would have to be rebuilt when the words change.
      const DEPENDANTS = `
        select d.classid::regclass::text as kind from pg_depend d
         where d.refclassid = 'pg_proc'::regclass
           and d.refobjid in (select oid from pg_proc where proname in ('account_is_clinician', 'account_gets_every_chart'))
           and d.deptype <> 'e'`;
      expect(await q(DEPENDANTS)).toEqual([]);
      // That look would see one: a stored column and an index built on a helper, tried and undone.
      await c.query("begin");
      try {
        await c.query("alter table users add column rule_probe boolean generated always as (account_is_clinician(email::text)) stored");
        await c.query("create index rule_probe_idx on users ((account_gets_every_chart(email::text, false)))");
        expect((await q<{ kind: string }>(DEPENDANTS)).map((d) => d.kind).sort()).toEqual(["pg_attrdef", "pg_class"]);
      } finally {
        await c.query("rollback");
      }
      // On the column itself Postgres refuses outright (reading an enum as text is not immutable).
      await expect(
        c.query("create index rule_probe_idx on users ((account_is_clinician(account_type::text)))"),
      ).rejects.toMatchObject({ code: "42P17" });
    });

    test("no other function, view, default, check or policy of the database spells an account word", async () => {
      const WORDS = "'(doctor|clinician|triage)'";
      const functions = await q<{ proname: string }>(
        `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.prokind = 'f' and p.prosrc ~* $1
            and p.proname not like 'names_rule_%' order by 1`,
        [WORDS],
      );
      expect(functions.map((f) => f.proname)).toEqual(["account_gets_every_chart", "account_is_clinician"]);
      // (names_rule_*: the released rule this file installs to compare with.) The functions
      // that read the stored word at all are the chart rule's: two ask the helpers, one only
      // looks whether the word changed.
      const readers = await q<{ proname: string }>(
        `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.prokind = 'f' and p.prosrc ~ '\\maccount_type\\M'
            and p.proname not like 'names_rule_%' order by 1`,
      );
      expect(readers.map((f) => f.proname)).toEqual(["chart_access_on_users", "chart_access_wanted", "chart_sync_scope_for"]);
      const elsewhere = await one<{ views: number; defaults: number; policies: number }>(
        `select (select count(*) from pg_views where schemaname = 'public' and definition ~* $1)::int as views,
                (select count(*) from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
                  where a.atttypid = 'account_type'::regtype)::int as defaults,
                (select count(*) from pg_policies where coalesce(qual, '') || coalesce(with_check, '') ~* $1)::int as policies`,
        [WORDS],
      );
      expect(elsewhere).toEqual({ views: 0, defaults: 0, policies: 0 });
      // One check holds two of the words in lower case and means something else: which
      // accounts a kind of care provider is offered to (provider_kinds.audience). It is a
      // column of that table, compares no account type, and spells no word as it is stored.
      const checks = await q<{ name: string; definition: string }>(
        `select conname as name, pg_get_constraintdef(oid) as definition from pg_constraint
          where contype = 'c' and pg_get_constraintdef(oid) ~* $1 order by 1`,
        [WORDS],
      );
      expect(checks.map((check) => check.name)).toEqual(["provider_kinds_audience_known"]);
      expect(checks[0].definition).not.toContain("account_type");
      for (const stored of [...CLINICIAN_WORDS, TRIAGE]) expect(checks[0].definition).not.toContain(`'${stored}'`);
    });
  });
});
