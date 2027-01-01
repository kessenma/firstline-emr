// The demo's entry choices, against a real Postgres (docs/features/demo-mode-contract.md,
// section 2; docs/features/specialties-and-demo-entry, D14 to D16): the kind of account, admin
// rights and the specialty are set on the visitor's own copy and nowhere else; a role alone
// gives what it always gave; "resume" enters the copy used last and makes nothing; the limits
// and the reset treat the new kinds like the old roles.
//
// Runs only when DEMO_ENTRY_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker). IT RESETS THE WHOLE DATABASE it is pointed at: a throwaway copy only, and one
// of its own (it ends the app's connection pool when it finishes). It sets DEMO_MODE for this
// process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import type { DemoChoice } from "./entryChoice";
import { seedId } from "./seed";
import { hashVisitorKey, VISITOR_LIMITS } from "./visitorRules";
import { CLINICIAN } from "@firstline/shared/user";

const url = process.env.DEMO_ENTRY_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("the demo's entry choices, on a scratch database", () => {
  let pool: Pool;
  let session: typeof import("./session");
  let reset: typeof import("./reset");
  let visitors: typeof import("./visitors");
  const demoModeBefore = process.env.DEMO_MODE;

  const amira = seedId("users", "amira");
  const sara = seedId("users", "sara");
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const markWritten = () =>
    pool.query(
      "update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1",
    );
  let nextAddress = 0;
  /** A caller address of its own, so the per-address limit doesn't mix the tests up. */
  const address = () => `198.51.100.${(nextAddress += 1)}`;
  const kind = (role: "triage" | "doctor", adminRights: boolean, specialty: string | null = null): DemoChoice => ({
    resume: false,
    role,
    adminRights,
    accountType: role === "triage" ? "Triage" : CLINICIAN,
    specialty,
  });
  /** Enter and insist it worked. */
  const enter = async (wanted: Parameters<typeof session.enterDemo>[0], key: string | null, ip = address()) => {
    const entry = await session.enterDemo(wanted, ip, key);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    return entry;
  };
  /** The stored account, as the next request would find it. */
  const stored = async (userId: string) => {
    const [row] = await q<{ account_type: string; specialties: string[]; admin: boolean }>(
      `select u.account_type, u.doctor_specialty as specialties,
              exists (select 1 from admins a where a.user_id = u.id) as admin
         from users u where u.id = $1`,
      [userId],
    );
    return row;
  };
  /**
   * The two seeded accounts that copies are made from. `withStamp` adds when each row was last
   * written; a reset writes them again, so that part is compared between resets only.
   */
  const templates = (withStamp = false) =>
    q(
      `select u.id, u.account_type, u.doctor_specialty, u.email, u.authorized,
              ${withStamp ? "u.updated_at, u.xmin::text as written," : ""}
              (select count(*)::int from admins a where a.user_id = u.id) as admin_rows
         from users u where u.id = any($1::uuid[]) order by u.id`,
      [[amira, sara]],
    );

  /**
   * Which charts the account's phone gets (the other thread's `patient_access`, kept by
   * database triggers on `users` and `admins`): in step when working it out again changes
   * nothing.
   */
  const chartsInStep = async (userId: string) => {
    const rows = () =>
      q("select patient_id, reason from patient_access where user_id = $1 order by patient_id", [userId]);
    const kept = await rows();
    await pool.query("select chart_access_refresh($1, null)", [userId]);
    return JSON.stringify(await rows()) === JSON.stringify(kept) ? kept.length : -1;
  };
  /** How many patients the account's own copy of the patients holds. */
  const patientsOf = async (userId: string) =>
    (
      await q<{ n: number }>(
        "select count(*)::int as n from patients where demo_space = (select demo_space from users where id = $1)",
        [userId],
      )
    )[0].n;
  /**
   * The kept sync scope. A visitor's account is always sent charts one by one ("chart"): its
   * own space's, and with admin rights every one of them (entrySpaces.db.test.ts).
   */
  const syncScope = async (userId: string) => {
    const [row] = await q<{ kept: string | null; wanted: string | null }>(
      "select (select scope from sync_scope where user_id = $1) as kept, chart_sync_scope_for($1) as wanted",
      [userId],
    );
    expect(row.kept).toBe(row.wanted);
    return row.kept;
  };

  let templatesAtStart: unknown[];
  let templateRowsAtStart: unknown[];

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    pool = new Pool({ connectionString: url, max: 3 });
    session = await import("./session");
    reset = await import("./reset");
    visitors = await import("./visitors");
    expect((await q("select count(*)::int as n from demo_state"))[0].n).toBe(1);
    // Start from the seed with no visitors at all.
    await pool.query("update demo_visitors set left_at = now()");
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    expect((await q("select count(*)::int as n from demo_visitors"))[0].n).toBe(0);
    templatesAtStart = await templates();
    templateRowsAtStart = await templates(true);
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  describe("a new visitor", () => {
    test("Triage with admin rights is what the `admin` role alone gives, under its own word", async () => {
      const entry = await enter(kind("triage", true), null);
      expect(entry.user.id).not.toBe(amira);
      expect(entry.user.email.startsWith("triage-")).toBe(true);
      expect(entry.user.firstName).toBe("Amira");
      expect(await stored(entry.user.id)).toEqual({ account_type: "Triage", specialties: [], admin: true });
      expect(entry.user.admin).toBeTruthy();

      const alone = await enter("admin", null);
      expect(alone.user.email.startsWith("admin-")).toBe(true);
      expect(await stored(alone.user.id)).toEqual(await stored(entry.user.id));
    });

    test("Triage without admin rights: the same account, no admin row", async () => {
      const entry = await enter(kind("triage", false), null);
      expect(entry.user.admin).toBeFalsy();
      expect(await stored(entry.user.id)).toEqual({ account_type: "Triage", specialties: [], admin: false });
      // The seeded account's places and notices are the copy's all the same.
      const [{ n }] = await q<{ n: number }>(
        "select count(*)::int as n from user_notifications where user_id = $1",
        [entry.user.id],
      );
      expect(n).toBeGreaterThan(0);
    });

    test("a clinician gets the specialty chosen", async () => {
      const entry = await enter(kind("doctor", false, "Spine"), null);
      expect(entry.user.id).not.toBe(sara);
      expect(entry.user.email.startsWith("doctor-")).toBe(true);
      expect(entry.user.admin).toBeFalsy();
      expect(await stored(entry.user.id)).toEqual({
        account_type: CLINICIAN,
        specialties: ["Spine"],
        admin: false,
      });
    });

    test("a clinician who answered Telehealth gets the Medicine specialty chosen, new or found again", async () => {
      // The server's own fields need not have Medicine in use: the entry's answer decides.
      const entry = await enter({ ...kind("doctor", false, "Family medicine"), setup: "telehealth" }, null);
      expect(await stored(entry.user.id)).toEqual({ account_type: CLINICIAN, specialties: ["Family medicine"], admin: false });
      const again = await enter({ ...kind("doctor", false, "Cardiology"), setup: "telehealth" }, entry.visitor);
      expect(again.user.id).toBe(entry.user.id);
      expect((await stored(entry.user.id)).specialties).toEqual(["Cardiology"]);
      // Back to surgical with an orthopedic name: as before.
      const back = await enter({ ...kind("doctor", false, "Spine"), setup: "surgical" }, entry.visitor);
      expect((await stored(back.user.id)).specialties).toEqual(["Spine"]);
    });

    test("a clinician with admin rights: an admin row of their own, though the seeded account has none", async () => {
      const entry = await enter(kind("doctor", true, "Orthopedic Trauma"), null);
      expect(entry.user.admin).toBeTruthy();
      expect(await stored(entry.user.id)).toEqual({
        account_type: CLINICIAN,
        specialties: ["Orthopedic Trauma"],
        admin: true,
      });
      const [row] = await q<{ email: string; first_name: string }>(
        "select email, first_name from admins where user_id = $1",
        [entry.user.id],
      );
      expect(row).toEqual({ email: entry.user.email, first_name: "Sara" });
      expect((await q("select 1 from admins where user_id = $1", [sara])).length).toBe(0);
    });

    test("the `doctor` role alone still gives the seeded clinician's twin, without admin rights", async () => {
      const entry = await enter("doctor", null);
      const [seeded] = await q<{ doctor_specialty: string[] }>(
        "select doctor_specialty from users where id = $1",
        [sara],
      );
      expect(await stored(entry.user.id)).toEqual({
        account_type: CLINICIAN,
        specialties: seeded.doctor_specialty,
        admin: false,
      });
    });
  });

  describe("a returning visitor", () => {
    let key = "";
    let doctorCopy = "";
    let triageCopy = "";

    test("the same id and kind find the same copy, and new choices are set on it", async () => {
      const first = await enter(kind("doctor", false, "Spine"), null);
      key = first.visitor;
      doctorCopy = first.user.id;

      const same = await enter(kind("doctor", false, "Spine"), key);
      expect(same.user.id).toBe(doctorCopy);
      expect(same.visitor).toBe(key);
      // What the copy's phone is sent was worked out for the account as chosen.
      expect(await syncScope(doctorCopy)).toBe("chart");
      expect(await chartsInStep(doctorCopy)).toBeGreaterThan(0);

      const changed = await enter(kind("doctor", true, "Foot & Ankle"), key);
      expect(changed.user.id).toBe(doctorCopy);
      expect(changed.user.admin).toBeTruthy();
      expect(await stored(doctorCopy)).toEqual({
        account_type: CLINICIAN,
        specialties: ["Foot & Ankle"],
        admin: true,
      });
      // With admin rights: every chart of the visitor's own copy of the patients, one by one.
      expect(await syncScope(doctorCopy)).toBe("chart");
      expect(await chartsInStep(doctorCopy)).toBe(await patientsOf(doctorCopy));
    });

    test("the `doctor` role alone never enters with admin rights: they are taken off the copy first", async () => {
      const alone = await enter("doctor", key);
      expect(alone.user.id).toBe(doctorCopy);
      expect(alone.user.admin).toBeFalsy();
      // The role alone sets nothing else: the specialty chosen before stays.
      expect(await stored(doctorCopy)).toEqual({
        account_type: CLINICIAN,
        specialties: ["Foot & Ankle"],
        admin: false,
      });
    });

    test("another kind is another copy for the same id; resume enters the one used last, as it is", async () => {
      const triage = await enter(kind("triage", true), key);
      triageCopy = triage.user.id;
      expect(triageCopy).not.toBe(doctorCopy);
      expect(triage.visitor).toBe(key);

      const before = await stored(triageCopy);
      const resumed = await enter({ resume: true }, key);
      expect(resumed.user.id).toBe(triageCopy);
      expect(resumed.visitor).toBe(key);
      expect(await stored(triageCopy)).toEqual(before);

      // Use the clinician's copy again: now it is the last one.
      await pool.query(
        "update demo_visitors set last_seen_at = now() + interval '1 minute' where id = (select demo_visitor_id from users where id = $1)",
        [doctorCopy],
      );
      const beforeDoctor = await stored(doctorCopy);
      const resumedDoctor = await enter({ resume: true }, key);
      expect(resumedDoctor.user.id).toBe(doctorCopy);
      expect(await stored(doctorCopy)).toEqual(beforeDoctor);
    });

    test("a copy the visitor changed comes back as they left it", async () => {
      // What Profile lets a visitor with admin rights do to their own account.
      await pool.query(
        "update users set account_type = 'Triage', doctor_specialty = array['Spine', 'Orthopedic Trauma'] where id = $1",
        [doctorCopy],
      );
      const resumed = await enter({ resume: true }, key);
      expect(resumed.user.id).toBe(doctorCopy);
      expect(await stored(doctorCopy)).toEqual({
        account_type: "Triage",
        specialties: ["Spine", "Orthopedic Trauma"],
        admin: false,
      });
      // Asking for the kind again puts the copy back to what was asked for.
      await enter(kind("doctor", false, "Spine"), key);
      expect(await stored(doctorCopy)).toEqual({
        account_type: CLINICIAN,
        specialties: ["Spine"],
        admin: false,
      });
    });

    test("resume makes nothing: no id, an unknown id or a left one answers 410", async () => {
      const [{ n: before }] = await q<{ n: number }>("select count(*)::int as n from demo_visitors");
      for (const id of [null, "z".repeat(22), "not an id"]) {
        expect(await session.enterDemo({ resume: true }, address(), id)).toEqual({
          ok: false,
          status: 410,
          error: session.DEMO_NOTHING_TO_RESUME,
        });
      }
      const gone = await enter(kind("triage", false), null);
      expect(await visitors.forgetVisitor(hashVisitorKey(gone.visitor), new Date())).toBe(1);
      expect((await session.enterDemo({ resume: true }, address(), gone.visitor)).ok).toBe(false);
      const [{ n: after }] = await q<{ n: number }>("select count(*)::int as n from demo_visitors");
      expect(after).toBe(before + 1);
    });

    test("the visitor check describes the copy used last, and only to the holder of its id", async () => {
      const facts = await visitors.lastCopyFacts(hashVisitorKey(key));
      expect(facts).toMatchObject({ role: "doctor", accountType: CLINICIAN, specialties: ["Spine"], adminRights: false });
      const [{ last_seen_at: lastSeen }] = await q<{ last_seen_at: Date }>(
        "select last_seen_at from demo_visitors where id = (select demo_visitor_id from users where id = $1)",
        [doctorCopy],
      );
      expect(facts?.lastSeenAt.toISOString()).toBe(lastSeen.toISOString());
      // Asking changes nothing: not the last use, not the account.
      const [{ n: visitorsBefore }] = await q<{ n: number }>("select count(*)::int as n from demo_visitors");
      const { checkVisitor } = await import("./visitorCheck");
      const ask = (body: unknown, cookieHeader: string | null = null) =>
        checkVisitor({ bodyText: JSON.stringify(body), cookieHeader, address: address(), lookUp: visitors.lastCopyFacts });
      expect(await ask({ visitor: key })).toEqual({
        status: 200,
        body: {
          known: true,
          label: "Clinician",
          field: "Orthopedics",
          specialty: "Spine",
          adminRights: false,
          lastUsed: lastSeen.toISOString(),
        },
      });
      expect((await ask({}, `fl_demo_visitor=${key}`)).body).toMatchObject({ known: true, label: "Clinician" });
      // Nobody else's id, and nothing that is not a visitor id, finds it.
      for (const guess of ["z".repeat(22), doctorCopy, hashVisitorKey(key), seedId("users", "sara")]) {
        expect((await ask({ visitor: guess })).body).toEqual({ known: false });
      }
      expect((await ask({})).body).toEqual({ known: false });
      const [{ n: visitorsAfter }] = await q<{ n: number }>("select count(*)::int as n from demo_visitors");
      expect(visitorsAfter).toBe(visitorsBefore);
      expect((await visitors.lastCopyFacts(hashVisitorKey(key)))?.lastSeenAt.toISOString()).toBe(lastSeen.toISOString());
      // A seeded account is nobody's copy: no id describes it.
      expect((await q("select 1 from demo_visitors v join users u on u.demo_visitor_id = v.id where u.id = $1", [sara])).length).toBe(0);
    });

    test("own admin rights: switched on the visitor's copy, and the next request has them", async () => {
      const { setOwnAdminRights } = await import("./ownRights");
      const { db } = await import("@/db/connection");
      const switchFor = (userId: string | null, adminRights: unknown) =>
        setOwnAdminRights({
          bodyText: JSON.stringify({ adminRights }),
          userId,
          setRights: (id, on) => visitors.setCopyAdminRights(db, id, on, new Date()),
        });
      const adminRowsBefore = await q("select user_id from admins where user_id <> $1 order by 1", [doctorCopy]);

      expect((await stored(doctorCopy)).admin).toBe(false);
      const chartsWithout = await chartsInStep(doctorCopy);
      expect(chartsWithout).toBeGreaterThan(0);
      expect(await switchFor(doctorCopy, true)).toEqual({ status: 200, body: { ok: true, adminRights: true } });
      expect((await stored(doctorCopy)).admin).toBe(true);
      // What the account's phone is sent follows at once: with admin rights, every chart of
      // the visitor's own copy of the patients.
      expect(await syncScope(doctorCopy)).toBe("chart");
      expect(await chartsInStep(doctorCopy)).toBe(await patientsOf(doctorCopy));
      // Twice is the same as once.
      expect((await switchFor(doctorCopy, true)).status).toBe(200);
      expect((await q("select 1 from admins where user_id = $1", [doctorCopy])).length).toBe(1);
      // Resume and the visitor check see it; the account type and specialty are untouched.
      const resumed = await enter({ resume: true }, key);
      expect(resumed.user.id).toBe(doctorCopy);
      expect(resumed.user.admin).toBeTruthy();
      expect(await visitors.lastCopyFacts(hashVisitorKey(key))).toMatchObject({ adminRights: true, specialties: ["Spine"] });

      expect(await switchFor(doctorCopy, false)).toEqual({ status: 200, body: { ok: true, adminRights: false } });
      expect(await stored(doctorCopy)).toEqual({ account_type: CLINICIAN, specialties: ["Spine"], admin: false });
      expect(await syncScope(doctorCopy)).toBe("chart");
      expect(await chartsInStep(doctorCopy)).toBe(chartsWithout);
      expect((await switchFor(doctorCopy, false)).status).toBe(200);

      // Nobody else's rights moved.
      expect(await q("select user_id from admins where user_id <> $1 order by 1", [doctorCopy])).toEqual(adminRowsBefore);
    });

    test("own admin rights are never a seeded account's: signed in as one, the answer is the demo's 403", async () => {
      const { setOwnAdminRights } = await import("./ownRights");
      const { db } = await import("@/db/connection");
      const adminRowsBefore = await q("select user_id, email, admin_start_date from admins order by 1");
      for (const seeded of [sara, amira, seedId("users", "omar"), seedId("users", "huda")]) {
        for (const adminRights of [true, false]) {
          const out = await setOwnAdminRights({
            bodyText: JSON.stringify({ adminRights }),
            userId: seeded,
            setRights: (id, on) => visitors.setCopyAdminRights(db, id, on, new Date()),
          });
          expect(out.status).toBe(403);
          expect(out.body).toMatchObject({ demo: true, code: "demo_blocked" });
        }
      }
      // An account that does not exist is answered the same way.
      expect(await visitors.setCopyAdminRights(db, "c0ffee00-0000-4000-8000-000000000009", true, new Date())).toBe(false);
      expect(await q("select user_id, email, admin_start_date from admins order by 1")).toEqual(adminRowsBefore);
    });

    test("through the request body: the id of one visitor never reaches another's copy", async () => {
      const other = await enter(kind("doctor", true, "Spine"), null);
      const headers = { get: (name: string) => (name === "x-forwarded-for" ? address() : null) };
      const mine = await session.enterDemoFromBody(JSON.stringify({ resume: true, visitor: key }), headers);
      expect(mine.ok && mine.user.id).toBe(doctorCopy);
      const theirs = await session.enterDemoFromBody(JSON.stringify({ resume: true, visitor: other.visitor }), headers);
      expect(theirs.ok && theirs.user.id).toBe(other.user.id);
      // A copy's own id or e-mail is not a visitor id and finds nothing.
      for (const guess of [other.user.id, other.user.email, hashVisitorKey(other.visitor)]) {
        const answer = await session.enterDemoFromBody(JSON.stringify({ resume: true, visitor: guess }), headers);
        expect(answer.ok).toBe(false);
      }
    });

    // The data shape number (lib/dataShape.ts): the body may state the app's; the server's is 1.
    test("the data shape number: nobody is refused at 1; with a stand-in of 2 an app that is too old gets 426 and nothing is made", async () => {
      const { forceServerDataShapeForTests } = await import("@/lib/dataShape");
      const { NOT_A_DATA_SHAPE } = await import("@/lib/testing/dataShapeValues");
      const { mobileSessionBody } = await import("@/lib/mobileSession");
      const headers = { get: (name: string) => (name === "x-forwarded-for" ? address() : null) };
      const send = (body: Record<string, unknown>) => session.enterDemoFromBody(JSON.stringify(body), headers);
      const again = { resume: true, visitor: key };
      const numberIn = (token: string) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).ds;
      const rows = async () =>
        (await q<{ n: number }>("select (select count(*) from users)::int + (select count(*) from demo_visitors)::int as n"))[0].n;

      for (const extra of [{}, { dataShape: 1 }, { dataShape: 2 }, ...NOT_A_DATA_SHAPE.map((dataShape) => ({ dataShape }))]) {
        const entry = await send({ ...again, ...extra });
        expect(entry.ok && entry.user.id).toBe(doctorCopy);
        if (entry.ok) expect(numberIn(mobileSessionBody(entry.user).authToken)).toBe(1);
      }

      const before = await rows();
      forceServerDataShapeForTests(2);
      try {
        for (const extra of [{}, { dataShape: 1 }, ...NOT_A_DATA_SHAPE.map((dataShape) => ({ dataShape }))]) {
          for (const choice of [again, { role: "admin" }, { role: "doctor", adminRights: false, specialty: "Spine" }]) {
            expect(await send({ ...choice, ...extra })).toEqual({
              ok: false,
              status: 426,
              error: "This app is too old for this server. Update the app.",
              code: "APP_TOO_OLD",
            });
          }
        }
        expect(await rows()).toBe(before);
        const entry = await send({ ...again, dataShape: 2 });
        expect(entry.ok && entry.user.id).toBe(doctorCopy);
        if (entry.ok) expect(numberIn(mobileSessionBody(entry.user).authToken)).toBe(2);
      } finally {
        forceServerDataShapeForTests(null);
      }
    });

    test("entering, choosing and resuming never wrote a seeded account's row", async () => {
      // No reset has run since the start, so the rows themselves must be untouched.
      expect(await templates(true)).toEqual(templateRowsAtStart);
    });

    test("leaving lets every copy of the id go: starting fresh leaves nothing behind to pick up", async () => {
      expect(await visitors.forgetVisitor(hashVisitorKey(key), new Date())).toBe(2);
      expect((await session.enterDemo({ resume: true }, address(), key)).ok).toBe(false);
      expect(await visitors.lastCopyFacts(hashVisitorKey(key))).toBeNull();
      const fresh = await enter(kind("doctor", false, "Spine"), key);
      expect(fresh.user.id).not.toBe(doctorCopy);
      // The copies let go are removed by the next reset; nothing points at them afterwards.
      await markWritten();
      expect((await reset.resetDemo()).outcome).toBe("reset");
      expect((await q("select id from users where id = any($1::uuid[])", [[doctorCopy, triageCopy]])).length).toBe(0);
      expect((await q("select 1 from admins where user_id = any($1::uuid[])", [[doctorCopy, triageCopy]])).length).toBe(0);
      expect((await q("select id from users where id = $1", [fresh.user.id])).length).toBe(1);
    });
  });

  describe("the limits and the reset", () => {
    test("new copies of every kind count towards the per-address limit", async () => {
      const ip = "192.0.2.10";
      const kinds = [kind("triage", true), kind("triage", false), kind("doctor", true, "Spine"), kind("doctor", false, "Spine")];
      for (let i = 0; i < VISITOR_LIMITS.newPerAddressPerHour; i++) {
        await enter(kinds[i % kinds.length], null, ip);
      }
      for (const wanted of [...kinds, "admin" as const, "doctor" as const]) {
        const refused = await session.enterDemo(wanted, ip, null);
        expect(refused.ok).toBe(false);
        if (!refused.ok) expect(refused.status).toBe(429);
      }
    });

    test("past the total, the demo is busy for every kind", async () => {
      const [{ n: live }] = await q<{ n: number }>(
        "select count(*)::int as n from demo_visitors where left_at is null",
      );
      await pool.query(
        `insert into demo_visitors (role, key_hash, ip_hash)
         select 'triage', null, 'filler' from generate_series(1, $1)`,
        [VISITOR_LIMITS.liveTotal - live],
      );
      for (const wanted of [kind("triage", true), kind("doctor", false, "Spine")]) {
        const busy = await session.enterDemo(wanted, address(), null);
        expect(busy.ok).toBe(false);
        if (!busy.ok) expect(busy.status).toBe(503);
      }
      await pool.query("delete from demo_visitors where ip_hash = 'filler'");
    });

    test("a reset keeps a copy as chosen, links it again, and resume still finds it", async () => {
      const entry = await enter(kind("doctor", true, "Pediatric Orthopedics"), null);
      const before = await stored(entry.user.id);
      await markWritten();
      const result = await reset.resetDemo();
      expect(result.outcome).toBe("reset");
      expect(await stored(entry.user.id)).toEqual(before);
      expect(before).toEqual({
        account_type: CLINICIAN,
        specialties: ["Pediatric Orthopedics"],
        admin: true,
      });
      const [{ n: places }] = await q<{ n: number }>(
        "select count(*)::int as n from patient_care_team where user_id = $1",
        [entry.user.id],
      );
      expect(places).toBeGreaterThan(0);
      const resumed = await enter({ resume: true }, entry.visitor);
      expect(resumed.user.id).toBe(entry.user.id);
    });

    test("every copy has its visitor row and every visitor row its copy", async () => {
      expect(
        await q(
          `select u.id from users u left join demo_visitors v on v.id = u.demo_visitor_id
            where u.demo_visitor_id is not null and v.id is null`,
        ),
      ).toEqual([]);
      expect(
        await q(
          `select v.id from demo_visitors v
            where not exists (select 1 from users u where u.demo_visitor_id = v.id)`,
        ),
      ).toEqual([]);
    });
  });

  test("after the resets too, the seeded accounts are what they were", async () => {
    expect(await templates()).toEqual(templatesAtStart);
  });
});
