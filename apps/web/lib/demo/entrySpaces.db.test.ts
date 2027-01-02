// The entry's choices on top of visitors' own patients, against a real Postgres
// (docs/features/specialties-and-demo-entry, D14 to D16; docs/features/demo-per-visitor.md,
// step B): every account one visitor holds, of whatever kind, is in that visitor's one space;
// admin rights, the account type and the specialty change which of the space's charts an account
// holds and never the space; "am I known" and resume say nothing about it; starting fresh and the
// cleanup take the accounts and the space together.
//
// "What a phone is sent" is read from the sync rules themselves: each bucket's parameter query
// (apps/powersync-server/config/sync-rules.yaml) is run for the account against this database.
//
// Runs only when DEMO_ENTRY_SPACES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker). IT RESETS THE WHOLE DATABASE it is pointed at: a throwaway copy only, and one
// of its own (it ends the app's connection pool when it finishes). It sets DEMO_MODE for this
// process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import type { UserSession } from "@/lib/dal";
import type { DemoChoice } from "./entryChoice";
import { DEMO_SAMPLE_SOURCE } from "./sampleNotices";
import { seedId } from "./seed";
import { SPACE_TABLES } from "./spaces";
import { hashVisitorKey } from "./visitorRules";
import { CLINICIAN } from "@firstline/shared/user";

const url = process.env.DEMO_ENTRY_SPACES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const RULES = readFileSync(resolve(import.meta.dir, "../../../powersync-server/config/sync-rules.yaml"), "utf8");

/** Each bucket's parameter queries, as written in the rules file. */
function parameterQueries(): Array<{ bucket: string; query: string }> {
  const out: Array<{ bucket: string; query: string }> = [];
  for (const [, name] of RULES.matchAll(/\n {2}([a-z_]+):\n/g)) {
    const rest = RULES.slice(RULES.indexOf(`\n  ${name}:\n`) + 1);
    const next = rest.slice(1).search(/\n {2}[a-z_]+:\n/);
    const text = (next < 0 ? rest : rest.slice(0, next + 1))
      .split("\n")
      .filter((line) => !line.trim().startsWith("#"))
      .join("\n");
    const parameters = text.split(/\n\s+data:\n/)[0].split(/\n\s+parameters:\n/)[1] ?? "";
    for (const query of `\n${parameters}`.split(/\n\s+- /).slice(1)) {
      out.push({ bucket: name, query: query.replace(/\s+/g, " ").trim() });
    }
  }
  return out;
}

/** Buckets that carry the organization's (on a demo: the seeded clinic's) patients and people. */
const SHARED = [
  "global",
  "reference_data",
  "medication_orders",
  "chart_media",
  "clinical_lists",
  "anesthesia_record",
  "org_reference",
];

describe.skipIf(!url)("the entry's choices and visitors' own patients, on a scratch database", () => {
  let pool: Pool;
  let session: typeof import("./session");
  let reset: typeof import("./reset");
  let visitors: typeof import("./visitors");
  let spaces: typeof import("./spaces");
  let chartDb: typeof import("@/lib/patient/chartAccessDb");
  let listPage: typeof import("@/lib/patient/listPage");
  const demoModeBefore = process.env.DEMO_MODE;
  const queries = parameterQueries();

  const sara = seedId("users", "sara");
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const one = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await q<T>(text, values))[0];
  const markWritten = () =>
    pool.query(
      "update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1",
    );
  let nextAddress = 0;
  const address = () => `198.51.100.${(nextAddress += 1)}`;
  const kind = (role: "triage" | "doctor", adminRights: boolean, specialty: string | null = null): DemoChoice => ({
    resume: false,
    role,
    adminRights,
    accountType: role === "triage" ? "Triage" : CLINICIAN,
    specialty,
  });
  const enter = async (wanted: Parameters<typeof session.enterDemo>[0], key: string | null) => {
    const entry = await session.enterDemo(wanted, address(), key);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    return entry;
  };
  const spaceOf = async (userId: string) =>
    (await one<{ s: string | null }>("select demo_space as s from users where id = $1", [userId]))?.s ?? null;
  /** The charts an account's phone holds (patient_access), as "<patient>|<reason>". */
  const held = async (userId: string) =>
    (
      await q<{ k: string }>(
        "select patient_id || '|' || reason as k from patient_access where user_id = $1 order by 1",
        [userId],
      )
    ).map((r) => r.k);
  /** The buckets the sync rules give an account, with the parameter values of each. */
  const buckets = async (userId: string) => {
    const out: Record<string, string[]> = {};
    for (const { bucket, query } of queries) {
      const rows = await pool.query({
        text: query.replace(/request\.user_id\(\)/g, "$1::uuid"),
        values: [userId],
        rowMode: "array",
      });
      if (rows.rows.length > 0) {
        out[bucket] = [...(out[bucket] ?? []), ...rows.rows.map((r: unknown[]) => String(r[0]))].sort();
      }
    }
    return out;
  };
  /** The spaces of the charts and conversations an account's buckets name. */
  const spacesSent = async (sent: Record<string, string[]>) => {
    const patients = [...(sent.chart ?? []), ...(sent.user_care_team ?? [])];
    const threads = sent.user_telegram_messaging ?? [];
    const rows = await q<{ s: string | null }>(
      `select demo_space::text as s from patients where id = any($1::uuid[])
       union select demo_space::text from telegram_threads where id = any($2::uuid[])`,
      [patients, threads],
    );
    return rows.map((r) => r.s).sort();
  };
  const sessionOf = async (userId: string): Promise<UserSession> => {
    const u = await one<{
      email: string;
      account_type: string;
      doctor_specialty: string[] | null;
      demo_space: string | null;
      admin: boolean;
    }>(
      `select u.email, u.account_type, u.doctor_specialty, u.demo_space,
              exists (select 1 from admins a where a.user_id = u.id) as admin
         from users u where u.id = $1`,
      [userId],
    );
    return {
      isAuth: true,
      userId,
      email: u.email,
      accountType: u.account_type,
      isAdmin: u.admin,
      doctorSpecialty: u.doctor_specialty ?? [],
      demoSpace: u.demo_space,
    };
  };
  const listed = async (userId: string) =>
    (await listPage.patientListPage(await sessionOf(userId), undefined, null, 500)).data.map((p) => p.id).sort();
  /** Every chart row of a space, as a count and a hash per table: what must not move. */
  // The chart tables of a space: every space table but team_members, whose rows are the
  // accounts' own (each account that joins brings its memberships; checked on their own).
  const chartsOf = async (space: string) => {
    const out: Record<string, string> = {};
    for (const table of SPACE_TABLES.filter((t) => t !== "team_members")) {
      const row = await one<{ n: number; h: string }>(
        `select count(*)::int as n, md5(coalesce(string_agg(t::text, '|' order by t.id::text), '')) as h
           from "${table}" t where t.demo_space = $1`,
        [space],
      );
      out[table] = `${row.n} ${row.h}`;
    }
    return out;
  };
  /** Rows of a space anywhere: the chart tables and the accounts' own. */
  const rowsInSpace = async (space: string) => {
    let n = 0;
    for (const table of [...SPACE_TABLES, "users", "admins", "user_settings"]) {
      n += (await one<{ n: number }>(`select count(*)::int as n from "${table}" where demo_space = $1`, [space])).n;
    }
    return n;
  };
  const ownRights = async (userId: string, adminRights: boolean) => {
    const { setOwnAdminRights } = await import("./ownRights");
    const { db } = await import("@/db/connection");
    const out = await setOwnAdminRights({
      bodyText: JSON.stringify({ adminRights }),
      userId,
      setRights: (id, on) => visitors.setCopyAdminRights(db, id, on, new Date()),
    });
    expect(out.status).toBe(200);
  };
  const copiesIn = (space: string, ids: string[]) => ids.map((id) => spaces.demoCopyId(space, id)).sort();

  let templatePatients: string[] = [];
  let seededHeldBefore: unknown[] = [];
  const seededHeld = () =>
    q(
      `select pa.user_id, pa.patient_id, pa.reason from patient_access pa
         join users u on u.id = pa.user_id where u.demo_space is null order by 1, 2`,
    );

  // Visitor A holds three accounts; visitor B one.
  let keyA = "";
  let spaceA = "";
  let triageA = "";
  let clinicianA = "";
  let adminA = "";
  let keyB = "";
  let spaceB = "";
  let triageB = "";

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    pool = new Pool({ connectionString: url, max: 3 });
    session = await import("./session");
    reset = await import("./reset");
    visitors = await import("./visitors");
    spaces = await import("./spaces");
    chartDb = await import("@/lib/patient/chartAccessDb");
    listPage = await import("@/lib/patient/listPage");
    expect((await one<{ n: number }>("select count(*)::int as n from demo_state")).n).toBe(1);
    await pool.query("update demo_visitors set left_at = now()");
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    templatePatients = (await q<{ id: string }>("select id from patients order by id")).map((r) => r.id);
    seededHeldBefore = await seededHeld();
    expect(templatePatients.length).toBeGreaterThan(0);
    // Every bucket of the rules file was read.
    expect(new Set(queries.map((p) => p.bucket)).size).toBe([...RULES.matchAll(/\n {2}([a-z_]+):\n/g)].length);
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  describe("one visitor, every kind of account, one space", () => {
    test("the first account makes the space; each further kind joins it, and no patient is copied twice", async () => {
      const first = await enter(kind("triage", true), null);
      keyA = first.visitor;
      triageA = first.user.id;
      spaceA = (await spaceOf(triageA))!;
      expect(spaceA).toBeTruthy();
      const patientsIn = async () =>
        (await one<{ n: number }>("select count(*)::int as n from patients where demo_space = $1", [spaceA])).n;
      expect(await patientsIn()).toBe(templatePatients.length);
      const charts = await chartsOf(spaceA);

      clinicianA = (await enter(kind("doctor", false, "Spine"), keyA)).user.id;
      adminA = (await enter("admin", keyA)).user.id;
      expect(new Set([triageA, clinicianA, adminA]).size).toBe(3);
      for (const id of [triageA, clinicianA, adminA]) expect(await spaceOf(id)).toBe(spaceA);
      expect(await patientsIn()).toBe(templatePatients.length);
      // Joining moved no patient: the same rows, apart from the places the new accounts took over.
      expect((await chartsOf(spaceA)).patient_list_items).toBe(charts.patient_list_items);
      expect(Object.fromEntries(Object.entries(await chartsOf(spaceA)).map(([t, v]) => [t, v.split(" ")[0]]))).toEqual(
        Object.fromEntries(Object.entries(charts).map(([t, v]) => [t, v.split(" ")[0]])),
      );

      // The accounts' own rows carry the space too.
      expect(
        await q(
          `select 'admins' as t, user_id from admins where user_id = any($1::uuid[]) and demo_space is distinct from $2
           union all
           select 'user_settings', user_id from user_settings where user_id = any($1::uuid[]) and demo_space is distinct from $2`,
          [[triageA, clinicianA, adminA], spaceA],
        ),
      ).toEqual([]);
      expect((await q("select 1 from admins where user_id = any($1::uuid[])", [[triageA, clinicianA, adminA]])).length).toBe(2);
      // Each account holds copies of its template's memberships (Amira for triage and admin, Sara
      // for the clinician), in the space, so the visitor can use My cases on the missions.
      const templateRows = async (key: string) =>
        (await one<{ n: number }>("select count(*)::int as n from team_members where user_id = $1 and demo_space is null and left_at is null", [seedId("users", key)])).n;
      const memberships = await q<{ user_id: string; n: number }>(
        "select user_id, count(*)::int as n from team_members where demo_space = $1 and left_at is null group by user_id",
        [spaceA],
      );
      const byUser = Object.fromEntries(memberships.map((r) => [r.user_id, r.n]));
      expect([byUser[triageA], byUser[clinicianA], byUser[adminA]]).toEqual([await templateRows("amira"), await templateRows("sara"), await templateRows("amira")]);
      expect(await templateRows("amira")).toBeGreaterThan(0);
    });

    test("entering again with other choices, and resuming, never moves an account to another space", async () => {
      for (const wanted of [
        kind("doctor", true, "Foot & Ankle"),
        kind("doctor", false, "Spine"),
        kind("triage", false),
        kind("triage", true),
        "doctor" as const,
        "admin" as const,
        { resume: true } as const,
      ]) {
        const entry = await enter(wanted, keyA);
        expect([triageA, clinicianA, adminA]).toContain(entry.user.id);
        expect(await spaceOf(entry.user.id)).toBe(spaceA);
      }
      // Still three accounts and one space for this id.
      const mine = await q<{ id: string; demo_space: string | null }>(
        `select u.id, u.demo_space from users u join demo_visitors v on v.id = u.demo_visitor_id
          where v.key_hash = $1 and v.left_at is null`,
        [hashVisitorKey(keyA)],
      );
      expect(mine.map((r) => r.id).sort()).toEqual([triageA, clinicianA, adminA].sort());
      expect([...new Set(mine.map((r) => r.demo_space))]).toEqual([spaceA]);
      // The clinician is as last asked for: no admin rights, the specialty kept by a role alone.
      await enter(kind("doctor", false, "Spine"), keyA);
    });

    test("triage with admin rights holds every chart of the space, and is sent the space's admin buckets", async () => {
      expect(await held(triageA)).toEqual(templatePatients.map((id) => `${spaces.demoCopyId(spaceA, id)}|space`).sort());
      const sent = await buckets(triageA);
      for (const name of SHARED) expect(`${name}: ${sent[name] ?? "none"}`).toBe(`${name}: none`);
      expect(sent.demo_space).toEqual([spaceA]);
      expect(sent.demo_space_admin).toEqual([spaceA]);
      expect(sent.demo_admin).toEqual(["admin"]);
      expect(sent.demo_org).toEqual(["org"]);
      expect(sent.chart).toEqual(copiesIn(spaceA, templatePatients));
      expect(await spacesSent(sent)).toEqual([spaceA]);
    });

    test("a clinician without admin rights holds the charts the rule opens, inside the space only", async () => {
      const mine = await held(clinicianA);
      expect(mine.length).toBeGreaterThan(0);
      for (const k of mine) expect(["care_team", "specialty", "case"]).toContain(k.split("|")[1]);
      // The specialty chosen at the entry counts, in the copies of this space.
      const spine = (
        await q<{ id: string }>("select id from patients where demo_space is null and 'Spine' = any(specialties)")
      ).map((r) => r.id);
      expect(spine.length).toBeGreaterThan(0);
      for (const id of copiesIn(spaceA, spine)) expect(mine.map((k) => k.split("|")[0])).toContain(id);

      const sent = await buckets(clinicianA);
      for (const name of [...SHARED, "demo_space_admin", "demo_admin"]) {
        expect(`${name}: ${sent[name] ?? "none"}`).toBe(`${name}: none`);
      }
      expect(sent.demo_space).toEqual([spaceA]);
      expect(sent.chart).toEqual(mine.map((k) => k.split("|")[0]).sort());
      expect(await spacesSent(sent)).toEqual([spaceA]);

      // On the web: their own copies by the chart rule, the list of the space, nothing else.
      const viewer = await sessionOf(clinicianA);
      expect((await chartDb.checkChartAccess(viewer, mine[0].split("|")[0])).status).toBe("allowed");
      expect((await chartDb.checkChartAccess(viewer, templatePatients[0])).status).toBe("missing");
      expect(await listed(clinicianA)).toEqual(copiesIn(spaceA, templatePatients));
    });
  });

  describe("a visitor's own admin rights", () => {
    test("switched on: the admins row is in the space, every chart of the space is held, no chart row moves", async () => {
      const before = await held(clinicianA);
      const charts = await chartsOf(spaceA);
      await ownRights(clinicianA, true);

      expect(await q("select demo_space from admins where user_id = $1", [clinicianA])).toEqual([{ demo_space: spaceA }]);
      expect(await spaceOf(clinicianA)).toBe(spaceA);
      expect(await held(clinicianA)).toEqual(templatePatients.map((id) => `${spaces.demoCopyId(spaceA, id)}|space`).sort());
      expect(await chartsOf(spaceA)).toEqual(charts);
      const sent = await buckets(clinicianA);
      for (const name of SHARED) expect(`${name}: ${sent[name] ?? "none"}`).toBe(`${name}: none`);
      expect(sent.demo_space_admin).toEqual([spaceA]);
      expect(sent.demo_admin).toEqual(["admin"]);
      expect(await spacesSent(sent)).toEqual([spaceA]);
      const viewer = await sessionOf(clinicianA);
      for (const id of copiesIn(spaceA, templatePatients)) {
        expect((await chartDb.checkChartAccess(viewer, id)).status).toBe("allowed");
      }
      expect((await chartDb.checkChartAccess(viewer, templatePatients[0])).status).toBe("missing");

      await ownRights(clinicianA, false);
      expect(await q("select 1 from admins where user_id = $1", [clinicianA])).toEqual([]);
      expect(await held(clinicianA)).toEqual(before);
      expect(await chartsOf(spaceA)).toEqual(charts);
      const after = await buckets(clinicianA);
      expect(after.demo_space_admin).toBeUndefined();
      expect(after.demo_admin).toBeUndefined();
      expect(after.demo_space).toEqual([spaceA]);
      // The visitor's other accounts were not touched.
      expect((await q("select 1 from admins where user_id = any($1::uuid[])", [[triageA, adminA]])).length).toBe(2);
    });

    test("switched off on a triage account: still every chart of the space, no admin bucket, no chart row moves", async () => {
      const charts = await chartsOf(spaceA);
      await ownRights(triageA, false);
      expect(await held(triageA)).toEqual(templatePatients.map((id) => `${spaces.demoCopyId(spaceA, id)}|space`).sort());
      const sent = await buckets(triageA);
      for (const name of [...SHARED, "demo_space_admin", "demo_admin"]) {
        expect(`${name}: ${sent[name] ?? "none"}`).toBe(`${name}: none`);
      }
      expect(sent.demo_space).toEqual([spaceA]);
      expect(sent.chart).toEqual(copiesIn(spaceA, templatePatients));
      expect(await chartsOf(spaceA)).toEqual(charts);
      const viewer = await sessionOf(triageA);
      expect(viewer.isAdmin).toBe(false);
      expect((await chartDb.checkChartAccess(viewer, spaces.demoCopyId(spaceA, templatePatients[0]))).status).toBe("allowed");
      expect((await chartDb.checkChartAccess(viewer, templatePatients[0])).status).toBe("missing");
      expect(await listed(triageA)).toEqual(copiesIn(spaceA, templatePatients));

      await ownRights(triageA, true);
      expect(await q("select demo_space from admins where user_id = $1", [triageA])).toEqual([{ demo_space: spaceA }]);
      expect(await chartsOf(spaceA)).toEqual(charts);
    });
  });

  describe("another visitor", () => {
    test("entering as triage without admin rights makes a space of their own, like any first account", async () => {
      const entry = await enter(kind("triage", false), null);
      keyB = entry.visitor;
      triageB = entry.user.id;
      spaceB = (await spaceOf(triageB))!;
      expect(spaceB).toBeTruthy();
      expect(spaceB).not.toBe(spaceA);
      expect(await q("select 1 from admins where user_id = $1", [triageB])).toEqual([]);
      expect(await held(triageB)).toEqual(templatePatients.map((id) => `${spaces.demoCopyId(spaceB, id)}|space`).sort());
      const sent = await buckets(triageB);
      for (const name of [...SHARED, "demo_space_admin", "demo_admin"]) {
        expect(`${name}: ${sent[name] ?? "none"}`).toBe(`${name}: none`);
      }
      expect(sent.demo_space).toEqual([spaceB]);
      expect(await spacesSent(sent)).toEqual([spaceB]);
      expect(await listed(triageB)).toEqual(copiesIn(spaceB, templatePatients));
    });

    test("nothing of one visitor reaches the other, whatever kind and rights each has", async () => {
      const b = await sessionOf(triageB);
      for (const id of [triageA, clinicianA, adminA]) {
        const a = await sessionOf(id);
        expect((await chartDb.checkChartAccess(a, spaces.demoCopyId(spaceB, templatePatients[0]))).status).toBe("missing");
        expect((await buckets(id)).chart.filter((p) => copiesIn(spaceB, templatePatients).includes(p))).toEqual([]);
      }
      expect((await chartDb.checkChartAccess(b, spaces.demoCopyId(spaceA, templatePatients[0]))).status).toBe("missing");
      // Switching rights in one space does nothing in the other.
      const chartsB = await chartsOf(spaceB);
      const heldB = await held(triageB);
      await ownRights(clinicianA, true);
      await ownRights(clinicianA, false);
      expect(await chartsOf(spaceB)).toEqual(chartsB);
      expect(await held(triageB)).toEqual(heldB);
    });
  });

  describe("a change of the account type or the specialty", () => {
    test("at the entry: another specialty changes the charts held, inside the space", async () => {
      const before = await held(clinicianA);
      const entry = await enter(kind("doctor", false, "Orthopedic Trauma"), keyA);
      expect(entry.user.id).toBe(clinicianA);
      expect(await spaceOf(clinicianA)).toBe(spaceA);
      const mine = await held(clinicianA);
      const trauma = (
        await q<{ id: string }>(
          "select id from patients where demo_space is null and 'Orthopedic Trauma' = any(specialties)",
        )
      ).map((r) => r.id);
      for (const id of copiesIn(spaceA, trauma)) expect(mine.map((k) => k.split("|")[0])).toContain(id);
      expect(await spacesSent(await buckets(clinicianA))).toEqual([spaceA]);
      await enter(kind("doctor", false, "Spine"), keyA);
      expect(await held(clinicianA)).toEqual(before);
    });

    test("in Profile: a triage account made a clinician keeps to the space, by the chart rule", async () => {
      const charts = await chartsOf(spaceB);
      // What Profile saves for a visitor who gave themselves admin rights, then took them back.
      await ownRights(triageB, true);
      await pool.query(
        "update users set account_type = 'Clinician', doctor_specialty = array['Spine'] where id = $1",
        [triageB],
      );
      await ownRights(triageB, false);
      expect(await spaceOf(triageB)).toBe(spaceB);
      const mine = await held(triageB);
      for (const k of mine) expect(["care_team", "specialty", "case"]).toContain(k.split("|")[1]);
      expect(mine.length).toBeLessThan(templatePatients.length);
      const sent = await buckets(triageB);
      for (const name of [...SHARED, "demo_space_admin", "demo_admin"]) {
        expect(`${name}: ${sent[name] ?? "none"}`).toBe(`${name}: none`);
      }
      expect(mine.length === 0 ? [] : await spacesSent(sent)).toEqual(mine.length === 0 ? [] : [spaceB]);
      const viewer = await sessionOf(triageB);
      expect((await chartDb.checkChartAccess(viewer, templatePatients[0])).status).toBe("missing");
      expect((await chartDb.checkChartAccess(viewer, spaces.demoCopyId(spaceA, templatePatients[0]))).status).toBe("missing");
      expect(await listed(triageB)).toEqual(copiesIn(spaceB, templatePatients));

      // Asking for the kind again at the entry puts the account back, in the same space.
      const again = await enter(kind("triage", false), keyB);
      expect(again.user.id).toBe(triageB);
      expect(await spaceOf(triageB)).toBe(spaceB);
      expect(await held(triageB)).toEqual(templatePatients.map((id) => `${spaces.demoCopyId(spaceB, id)}|space`).sort());
      expect(await chartsOf(spaceB)).toEqual(charts);
    });

    test("no account holds a chart outside its own space, and the seeded staff hold what they held", async () => {
      const { n } = await one<{ n: number }>(
        `select count(*)::int as n from patient_access pa join patients p on p.id = pa.patient_id
           join users u on u.id = pa.user_id where p.demo_space is distinct from u.demo_space`,
      );
      expect(n).toBe(0);
      expect(await seededHeld()).toEqual(seededHeldBefore);
      expect((await q("select 1 from patient_access where user_id = $1", [sara])).length).toBeGreaterThan(0);
    });
  });

  describe("is this visitor known, and resume, when one id holds several accounts", () => {
    test("both mean the account used last, and the answer says nothing about the space", async () => {
      const { checkVisitor } = await import("./visitorCheck");
      const ask = async () =>
        checkVisitor({
          bodyText: JSON.stringify({ visitor: keyA }),
          cookieHeader: null,
          address: address(),
          lookUp: visitors.lastCopyFacts,
        });
      const useLast = (userId: string, minutes: number) =>
        pool.query(
          `update demo_visitors set last_seen_at = now() + make_interval(mins => $2)
            where id = (select demo_visitor_id from users where id = $1)`,
          [userId, minutes],
        );
      const patientsOfSpace = copiesIn(spaceA, templatePatients);

      await useLast(clinicianA, 1);
      let answer = await ask();
      expect(answer.body).toMatchObject({ known: true, label: "Clinician", specialty: "Spine", adminRights: false });
      expect((await enter({ resume: true }, keyA)).user.id).toBe(clinicianA);

      await useLast(triageA, 2);
      answer = await ask();
      expect(answer.body).toMatchObject({ known: true, label: "Triage", specialty: null, adminRights: true });
      expect((await enter({ resume: true }, keyA)).user.id).toBe(triageA);

      const text = JSON.stringify(answer.body);
      expect(Object.keys(answer.body).sort()).toEqual(["adminRights", "field", "known", "label", "lastUsed", "specialty"]);
      for (const secret of [spaceA, triageA, clinicianA, adminA, ...patientsOfSpace]) expect(text).not.toContain(secret);
      // The other visitor's id finds the other visitor's account, in the other space.
      const other = await enter({ resume: true }, keyB);
      expect(other.user.id).toBe(triageB);
      expect(await spaceOf(other.user.id)).toBe(spaceB);
    });
  });

  describe("start fresh, the reset and the cleanup", () => {
    const orphans = async () => ({
      accountsWithoutSpace: await q(
        "select id from users where demo_visitor_id is not null and demo_space is null",
      ),
      spacesWithoutAccount: await (async () => {
        const found: string[] = [];
        for (const table of [...SPACE_TABLES, "admins", "user_settings"]) {
          const rows = await q<{ s: string }>(
            `select distinct t.demo_space::text as s from "${table}" t
              where t.demo_space is not null
                and not exists (select 1 from users u where u.demo_space = t.demo_space)`,
          );
          found.push(...rows.map((r) => `${table} ${r.s}`));
        }
        return found;
      })(),
      spacesOfSeveralVisitors: await q(
        `select u.demo_space from users u join demo_visitors v on v.id = u.demo_visitor_id
          where u.demo_space is not null group by u.demo_space
         having count(distinct coalesce(v.key_hash, v.id::text)) > 1`,
      ),
    });
    const nothingAmiss = { accountsWithoutSpace: [], spacesWithoutAccount: [], spacesOfSeveralVisitors: [] };
    let spaceAfterFresh = "";
    let triageAfterFresh = "";

    test("before anything is let go, every account has its space and every space its visitor", async () => {
      expect(await orphans()).toEqual(nothingAmiss);
    });

    test("leaving lets every account of the id go; the next entry gets a new space", async () => {
      expect(await visitors.forgetVisitor(hashVisitorKey(keyA), new Date())).toBe(3);
      expect(await visitors.lastCopyFacts(hashVisitorKey(keyA))).toBeNull();
      expect((await session.enterDemo({ resume: true }, address(), keyA)).ok).toBe(false);

      const fresh = await enter(kind("doctor", true, "Spine"), keyA);
      expect([triageA, clinicianA, adminA]).not.toContain(fresh.user.id);
      const freshSpace = (await spaceOf(fresh.user.id))!;
      expect(freshSpace).toBeTruthy();
      expect(freshSpace).not.toBe(spaceA);
      expect(
        (await one<{ n: number }>("select count(*)::int as n from patients where demo_space = $1", [freshSpace])).n,
      ).toBe(templatePatients.length);
      expect(await q("select demo_space from admins where user_id = $1", [fresh.user.id])).toEqual([
        { demo_space: freshSpace },
      ]);
      // Further kinds after starting fresh join the new space, not the one let go. The triage
      // kind and the admin entry are copies of the same seeded account.
      const second = await enter(kind("triage", false), keyA);
      expect(await spaceOf(second.user.id)).toBe(freshSpace);
      spaceAfterFresh = freshSpace;
      triageAfterFresh = second.user.id;
      const third = await enter("admin", keyA);
      expect(await spaceOf(third.user.id)).toBe(freshSpace);
      expect(
        (await one<{ n: number }>("select count(*)::int as n from patients where demo_space = $1", [freshSpace])).n,
      ).toBe(templatePatients.length);
      const chartsBefore = await chartsOf(freshSpace);

      // The reset removes what was let go: the three accounts and every row of their space.
      expect(await rowsInSpace(spaceA)).toBeGreaterThan(0);
      await markWritten();
      expect((await reset.resetDemo()).outcome).toBe("reset");
      expect(await rowsInSpace(spaceA)).toBe(0);
      expect((await q("select 1 from users where id = any($1::uuid[])", [[triageA, clinicianA, adminA]])).length).toBe(0);
      expect((await q("select 1 from patient_access where user_id = any($1::uuid[])", [[triageA, clinicianA, adminA]])).length).toBe(0);
      // What is in use came through: the three accounts, their rights, their space as it was.
      // Seeded notices (none for the accounts visitors copy) and the copy's own samples
      // (./sampleNotices.ts), counted apart.
      const notices = async (userId: string) =>
        (
          await one<{ n: number }>(
            `select count(*)::int as n from user_notifications l join notifications n on n.id = l.notification_id
              where l.user_id = $1 and n.source_id is distinct from $2`,
            [userId, DEMO_SAMPLE_SOURCE],
          )
        ).n;
      const samples = async (userId: string) =>
        (
          await one<{ n: number }>(
            `select count(*)::int as n from user_notifications l join notifications n on n.id = l.notification_id
              where l.user_id = $1 and n.source_id = $2`,
            [userId, DEMO_SAMPLE_SOURCE],
          )
        ).n;
      for (const [id, seeded] of [
        [fresh.user.id, sara],
        [second.user.id, seedId("users", "amira")],
        [third.user.id, seedId("users", "amira")],
      ]) {
        expect(await spaceOf(id)).toBe(freshSpace);
        // Each account has its seeded account's notices again, the two copies of one alike,
        // and its samples back.
        expect(await notices(id)).toBe(await notices(seeded));
        expect(await samples(id)).toBeGreaterThan(0);
      }
      expect(await chartsOf(freshSpace)).toEqual(chartsBefore);
      expect(await q("select 1 from admins where user_id = $1", [second.user.id])).toEqual([]);
      expect(await q("select demo_space from admins where user_id = $1", [third.user.id])).toEqual([
        { demo_space: freshSpace },
      ]);
      expect(await held(second.user.id)).toEqual(
        templatePatients.map((id) => `${spaces.demoCopyId(freshSpace, id)}|space`).sort(),
      );
      expect(await q("select demo_space from admins where user_id = $1", [fresh.user.id])).toEqual([
        { demo_space: freshSpace },
      ]);
      expect(
        (await one<{ n: number }>("select count(*)::int as n from patients where demo_space = $1", [freshSpace])).n,
      ).toBe(templatePatients.length);
      expect(await held(fresh.user.id)).toEqual(
        templatePatients.map((id) => `${spaces.demoCopyId(freshSpace, id)}|space`).sort(),
      );
      expect(await orphans()).toEqual(nothingAmiss);
    });

    test("one of a visitor's accounts unused for a day: it goes, the space stays with the others", async () => {
      await pool.query(
        `update demo_visitors set last_seen_at = now() - interval '25 hours'
          where id = (select demo_visitor_id from users where id = $1)`,
        [triageAfterFresh],
      );
      await markWritten();
      expect((await reset.resetDemo()).outcome).toBe("reset");
      expect(await q("select 1 from users where id = $1", [triageAfterFresh])).toEqual([]);
      expect(
        (await one<{ n: number }>("select count(*)::int as n from patients where demo_space = $1", [spaceAfterFresh])).n,
      ).toBe(templatePatients.length);
      expect(await orphans()).toEqual(nothingAmiss);
      // The visitor is still known, and asking for the kind again joins the same space.
      expect(await visitors.lastCopyFacts(hashVisitorKey(keyA))).not.toBeNull();
      const again = await enter(kind("triage", false), keyA);
      expect(again.user.id).not.toBe(triageAfterFresh);
      expect(await spaceOf(again.user.id)).toBe(spaceAfterFresh);
      expect(await held(again.user.id)).toEqual(
        templatePatients.map((id) => `${spaces.demoCopyId(spaceAfterFresh, id)}|space`).sort(),
      );
      expect(await orphans()).toEqual(nothingAmiss);
    });

    test("a day without use: the cleanup takes the account and the space together", async () => {
      expect(await rowsInSpace(spaceB)).toBeGreaterThan(0);
      await pool.query(
        `update demo_visitors set last_seen_at = now() - interval '25 hours'
          where id = (select demo_visitor_id from users where id = $1)`,
        [triageB],
      );
      await markWritten();
      expect((await reset.resetDemo()).outcome).toBe("reset");
      expect(await rowsInSpace(spaceB)).toBe(0);
      expect(await q("select 1 from users where id = $1", [triageB])).toEqual([]);
      expect(await orphans()).toEqual(nothingAmiss);
      expect(await seededHeld()).toEqual(seededHeldBefore);
    });
  });
});
