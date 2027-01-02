// A notification about another visitor's patient never stops a visitor from entering, against a
// real Postgres (docs/features/demo-per-visitor.md, "The copy").
//
// What happened before: a notice sent to every account of a type (a new patient to every Triage
// account, a new case to every clinician of a specialty) also reached the seeded accounts.
// Every new visitor starts from a seeded account's notifications, and the copy of that one
// pointed at a patient the new visitor's space does not hold: the entry failed, for everyone,
// until the next reset.
//
// These tests start from that state, written by hand as a server that ran the old code holds
// it, and never go through the code that now keeps such notices apart
// (lib/demo/notificationSpace.ts has its own tests): the entry must hold whatever a seeded
// account's list contains.
//
// Runs only when DEMO_VISITOR_NOTIFICATIONS_TEST_DATABASE_URL points at a scratch database built
// with `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries
// the demo marker):
//
//   DEMO_VISITOR_NOTIFICATIONS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/demo/visitorNotifications.db.test.ts
//
// IT RESETS THE WHOLE DATABASE it is pointed at, the way a demo server's nightly reset does:
// give it a throwaway copy and nothing else. It sets DEMO_MODE for this process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import type { DemoChoice } from "./entryChoice";
import { DEMO_SAMPLE_SOURCE } from "./sampleNotices";
import { seedId } from "./seed";

const url = process.env.DEMO_VISITOR_NOTIFICATIONS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("a seeded account's notification about another visitor's patient, on a scratch database", () => {
  let pool: Pool;
  let session: typeof import("./session");
  let reset: typeof import("./reset");
  let visitors: typeof import("./visitors");
  let connection: typeof import("@/db/connection");
  const demoModeBefore = process.env.DEMO_MODE;

  const amira = seedId("users", "amira");
  const sara = seedId("users", "sara");
  /** What the old code wrote, by its words. */
  const NEW_PATIENT = "New patient created: Made-up Strandedpatient";
  const NEW_CASE = "Made-up Strandednotice: a new case for your specialty.";
  const STRAY = [NEW_PATIENT, NEW_CASE];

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
    accountType: role === "triage" ? TRIAGE : CLINICIAN,
    specialty,
  });
  const enter = async (wanted: Parameters<typeof session.enterDemo>[0], key: string | null = null) => {
    const entry = await session.enterDemo(wanted, address(), key);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    return entry;
  };
  const spaceOf = async (userId: string) =>
    (await one<{ s: string | null }>("select demo_space as s from users where id = $1", [userId]))?.s ?? null;
  /**
   * An account's notifications: the message, and the space of the patient each is about. The
   * visitor's own sample notices (./sampleNotices.ts) are left out: `samplesOf` reads those.
   */
  const listOf = async (userId: string) =>
    (
      await q<{ message: string; about: string | null; read: boolean }>(
        `select n.message, case when n.patient_id is null then 'nobody' else coalesce(p.demo_space::text, 'seeded') end as about, l.read
           from user_notifications l
           join notifications n on n.id = l.notification_id
           left join patients p on p.id = n.patient_id
          where l.user_id = $1 and n.source_id is distinct from $2
          order by n.message, l.read`,
        [userId, DEMO_SAMPLE_SOURCE],
      )
    ).map((row) => ({ ...row }));
  /** An account's sample notices: the space of the patient each is about (none: 'nobody'). */
  const samplesOf = async (userId: string) =>
    (
      await q<{ about: string }>(
        `select case when n.patient_id is null then 'nobody' else coalesce(p.demo_space::text, 'seeded') end as about
           from user_notifications l
           join notifications n on n.id = l.notification_id
           left join patients p on p.id = n.patient_id
          where l.user_id = $1 and n.source_id = $2`,
        [userId, DEMO_SAMPLE_SOURCE],
      )
    ).map((row) => row.about);
  /** What a new copy of a seeded account must hold: that account's seeded notifications. */
  const seededListOf = async (templateId: string, space: string) =>
    (await listOf(templateId))
      .filter((row) => !STRAY.includes(row.message))
      .map((row) => ({ ...row, about: row.about === "seeded" ? space : row.about }));
  /** Write a notification and hand it to the accounts named, as the old code did. */
  const writeStray = async (message: string, patientId: string, sourceId: string, to: string[]) => {
    const { id } = await one<{ id: string }>(
      `insert into notifications (source_id, message, type, patient_id, redirect_to, category)
       values ($1, $2, 'patient_update', $3::uuid, $4, 'patient_action') returning id`,
      [sourceId, message, patientId, `/patient/${patientId}`],
    );
    for (const userId of to) {
      await pool.query("insert into user_notifications (user_id, notification_id, read) values ($1, $2, false)", [userId, id]);
    }
    return id;
  };

  let keyA = "";
  let triageA = "";
  let spaceA = "";
  let registered = "";
  let copyOfSeeded = "";

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    pool = new Pool({ connectionString: url, max: 3 });
    session = await import("./session");
    reset = await import("./reset");
    visitors = await import("./visitors");
    connection = await import("@/db/connection");
    expect((await q<{ n: number }>("select count(*)::int as n from demo_state"))[0].n).toBe(1);
    // Start from the seed with no visitors at all.
    await pool.query("update demo_visitors set left_at = now()");
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    expect((await q<{ n: number }>("select count(*)::int as n from demo_visitors"))[0].n).toBe(0);
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    await pool?.end();
    await connection?.getPool().end();
  });

  test("the state the old code left: seeded accounts hold notifications about one visitor's patients", async () => {
    const a = await enter(kind("triage", false));
    keyA = a.visitor;
    triageA = a.user.id;
    spaceA = (await spaceOf(triageA))!;
    expect(spaceA).toBeTruthy();
    // The seeded accounts visitors copy hold no seeded notices of their own: each visitor gets
    // one sample of every kind their role gets instead, about their own copies.
    expect(await listOf(amira)).toEqual([]);
    expect(await listOf(sara)).toEqual([]);
    expect(await samplesOf(amira)).toEqual([]);
    expect((await samplesOf(triageA)).length).toBeGreaterThan(0);
    expect((await samplesOf(triageA)).filter((about) => about !== "nobody" && about !== spaceA)).toEqual([]);

    // Visitor A registers a patient: it belongs to A's space.
    const created = await one<{ id: string; demo_space: string | null }>(
      `insert into patients (first_name, last_name, created_by_id, status, priority)
       values ('Made-up', 'Strandedpatient', $1, 'Pre-Op / Not Cleared', 'Routine')
       returning id, demo_space`,
      [triageA],
    );
    registered = created.id;
    expect(created.demo_space).toBe(spaceA);
    // "New patient" went to every Triage account: A's own, and the seeded ones.
    const triage = await q<{ id: string }>("select id from users where account_type = $1 and demo_visitor_id is null", [TRIAGE]);
    expect(triage.map((u) => u.id)).toContain(amira);
    await writeStray(NEW_PATIENT, registered, triageA, [triageA, ...triage.map((u) => u.id)]);

    // A gives a patient of their space a specialty: "new case" went to every clinician of it.
    const seeded = await one<{ id: string }>(
      // A seeded patient of sara's (her places in A's copies are hers too: A has no clinician yet).
      `select c.patient_id as id from patient_care_team c join patients p on p.id = c.patient_id
        where c.user_id = $1 and c.removed_at is null and p.demo_space is null order by 1 limit 1`,
      [sara],
    );
    copyOfSeeded = (await one<{ id: string }>("select demo_copy_id($1::uuid, $2::uuid) as id", [spaceA, seeded.id])).id;
    expect((await one<{ s: string }>("select demo_space as s from patients where id = $1", [copyOfSeeded])).s).toBe(spaceA);
    await writeStray(NEW_CASE, copyOfSeeded, triageA, [sara]);

    expect((await listOf(amira)).filter((row) => STRAY.includes(row.message))).toEqual([
      { message: NEW_PATIENT, about: spaceA, read: false },
    ]);
    expect((await listOf(sara)).filter((row) => STRAY.includes(row.message))).toEqual([
      { message: NEW_CASE, about: spaceA, read: false },
    ]);
  });

  test("the next visitors come in, every way there is, and get the seeded notifications and nothing else", async () => {
    const copiesBefore = (await one<{ n: number }>("select count(*)::int as n from notifications where message = any($1)", [STRAY])).n;
    expect(copiesBefore).toBe(2);

    const ways: Array<[string, Parameters<typeof session.enterDemo>[0], string]> = [
      ["triage, without admin rights", kind("triage", false), amira],
      ["triage, with admin rights", kind("triage", true), amira],
      ["a released build's admin", "admin", amira],
      ["a clinician", kind("doctor", false, "Spine"), sara],
      ["a clinician with admin rights", kind("doctor", true, "Foot & Ankle"), sara],
      ["a released build's doctor", "doctor", sara],
    ];
    for (const [label, wanted, templateId] of ways) {
      const entry = await session.enterDemo(wanted, address(), null);
      expect(`${label}: ${entry.ok ? 200 : `${entry.status} ${entry.error}`}`).toBe(`${label}: 200`);
      if (!entry.ok) continue;
      const space = (await spaceOf(entry.user.id))!;
      expect(space).toBeTruthy();
      expect(space).not.toBe(spaceA);
      const mine = await listOf(entry.user.id);
      // The seeded account's seeded notifications, each about the patient's copy in this
      // visitor's own space, with the read state it had.
      expect(mine).toEqual(await seededListOf(templateId, space));
      // Its own samples, each about a patient of its own space or about no patient.
      const samples = await samplesOf(entry.user.id);
      expect(samples.length).toBeGreaterThan(0);
      expect(samples.filter((about) => about !== "nobody" && about !== space)).toEqual([]);
      // Nothing about the other visitor's patients, by name or by patient.
      expect(mine.filter((row) => STRAY.includes(row.message))).toEqual([]);
      expect(mine.filter((row) => row.about === spaceA)).toEqual([]);
    }
    // And no copy of those notifications was made for anyone.
    expect((await one<{ n: number }>("select count(*)::int as n from notifications where message = any($1)", [STRAY])).n).toBe(
      copiesBefore,
    );
    expect(
      (
        await q<{ n: number }>(
          `select count(*)::int as n from notifications n left join patients p on p.id = n.patient_id
            where n.patient_id is not null and p.id is null`,
        )
      )[0].n,
    ).toBe(0);
  });

  test("the visitor whose patients they are adds a second account: it comes in too", async () => {
    const doctorA = await enter(kind("doctor", false, "Spine"), keyA);
    expect(await spaceOf(doctorA.user.id)).toBe(spaceA);
    const mine = await listOf(doctorA.user.id);
    expect(mine).toEqual(await seededListOf(sara, spaceA));
    // A's own notification about the patient A registered is still A's.
    expect((await listOf(triageA)).filter((row) => row.message === NEW_PATIENT)).toEqual([
      { message: NEW_PATIENT, about: spaceA, read: false },
    ]);
  });

  test("a copy without a space gets the seeded ones as they are, and none about a patient of a space", async () => {
    // Copies made before spaces existed have none. Nothing is kept of this: rolled back.
    const undo = new Error("undo");
    const stranger = await enter(kind("triage", false));
    let seen: Awaited<ReturnType<typeof listOf>> = [];
    let sampleSpaces: string[] = [];
    await pool.query("delete from user_notifications where user_id = $1", [stranger.user.id]);
    try {
      await connection.db.transaction(async (tx) => {
        await visitors.linkVisitorCopies(tx, [{ userId: stranger.user.id, templateId: amira, space: null }]);
        const rows = await tx.execute(sql`
          select n.message, case when n.patient_id is null then 'nobody' else coalesce(p.demo_space::text, 'seeded') end as about, l.read
            from user_notifications l join notifications n on n.id = l.notification_id left join patients p on p.id = n.patient_id
           where l.user_id = ${stranger.user.id}::uuid and n.source_id is distinct from ${DEMO_SAMPLE_SOURCE}::uuid order by n.message, l.read`);
        seen = (rows as unknown as { rows: typeof seen }).rows.map((row) => ({ ...row }));
        // Its samples are about the seeded patients themselves: a copy without a space has no copies.
        const samples = await tx.execute(sql`
          select coalesce(p.demo_space::text, 'seeded') as about
            from user_notifications l join notifications n on n.id = l.notification_id join patients p on p.id = n.patient_id
           where l.user_id = ${stranger.user.id}::uuid and n.source_id = ${DEMO_SAMPLE_SOURCE}::uuid`);
        sampleSpaces = (samples as unknown as { rows: { about: string }[] }).rows.map((row) => row.about);
        throw undo;
      });
    } catch (error) {
      if (error !== undo) throw error;
    }
    expect(seen).toEqual((await listOf(amira)).filter((row) => !STRAY.includes(row.message)));
    expect(sampleSpaces.length).toBeGreaterThan(0);
    expect(sampleSpaces.filter((about) => about !== "seeded")).toEqual([]);
  });

  test("linking again with the stray rows there, as after a reset: nothing fails, nothing of them is handed on", async () => {
    // The reset wipes notifications and links the kept copies again. Here the same call runs
    // with the seeded accounts still holding the two notifications.
    const copies = await q<{ id: string; role: string; space: string }>(
      `select u.id, v.role, u.demo_space as space from users u join demo_visitors v on v.id = u.demo_visitor_id
        where v.left_at is null order by v.created_at`,
    );
    // A's two accounts, the six ways in, and the copy of the test before.
    expect(copies.length).toBe(9);
    await pool.query("delete from user_notifications where user_id = any($1)", [copies.map((c) => c.id)]);
    const linked = await connection.db.transaction((tx) => visitors.relinkLiveVisitors(tx, new Date()));
    expect(linked).toBe(copies.length);
    for (const copy of copies) {
      const template = copy.role === "doctor" ? sara : amira;
      expect(await listOf(copy.id)).toEqual(await seededListOf(template, copy.space));
      expect((await samplesOf(copy.id)).length).toBeGreaterThan(0);
    }
  });

  test("a real reset: the kept visitors get their seeded notifications back, and everyone can still enter", async () => {
    const kept = await q<{ id: string; role: string; space: string }>(
      `select u.id, v.role, u.demo_space as space from users u join demo_visitors v on v.id = u.demo_visitor_id
        where v.left_at is null order by v.created_at`,
    );
    await markWritten();
    const result = await reset.resetDemo();
    expect(result.outcome).toBe("reset");
    if (result.outcome === "reset") expect(result.visitorsKept).toBe(kept.length);
    // The reset wiped the two notifications with everything else.
    expect((await one<{ n: number }>("select count(*)::int as n from notifications where message = any($1)", [STRAY])).n).toBe(0);
    for (const copy of kept) {
      const template = copy.role === "doctor" ? sara : amira;
      const mine = await listOf(copy.id);
      expect(mine).toEqual(await seededListOf(template, copy.space));
      // Its samples came back with the reset, about its own space.
      const samples = await samplesOf(copy.id);
      expect(samples.length).toBeGreaterThan(0);
      expect(samples.filter((about) => about !== "nobody" && about !== copy.space)).toEqual([]);
    }
    for (const wanted of [kind("triage", false), "admin", kind("doctor", false, "Spine")] as const) {
      expect((await session.enterDemo(wanted, address(), null)).ok).toBe(true);
    }
  });
});
