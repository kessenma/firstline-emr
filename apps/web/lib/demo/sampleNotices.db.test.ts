// A demo visitor's sample notices, against a real Postgres (docs/features/notification-taps/plan.md,
// D10; lib/demo/sampleNotices.ts): a visitor of each role gets one notice of each kind that role
// gets, each opening the visitor's own copy (patient, mission, staff chat); another choice of
// role brings that role's samples; a reset gives them back; nothing points at another visitor.
//
// Runs only when DEMO_SAMPLES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker):
//
//   DEMO_SAMPLES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/demo/sampleNotices.db.test.ts
//
// IT RESETS THE WHOLE DATABASE it is pointed at: a throwaway copy only. It sets DEMO_MODE for
// this process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { noticeKind, noticeKindsFor, type NoticeKindId } from "@firstline/shared/notifications";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import type { DemoChoice } from "./entryChoice";
import { DEMO_SAMPLE_SOURCE, SAMPLE_MISSION_KEY, roleOf, sampleNoticeId, sampleThreadId } from "./sampleNotices";
import { seedId } from "./seed";

const url = process.env.DEMO_SAMPLES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("each demo visitor's sample notices, on a scratch database", () => {
  let pool: Pool;
  let session: typeof import("./session");
  let reset: typeof import("./reset");
  let connection: typeof import("@/db/connection");
  const demoModeBefore = process.env.DEMO_MODE;

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as T[];
  const markWritten = () =>
    pool.query("update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1");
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

  interface Sample {
    id: string;
    type: string;
    patient_id: string | null;
    redirect_to: string | null;
    category: string | null;
    patient_space: string | null;
  }
  /** An account's samples, with the space of the patient each is about. */
  const samplesOf = (userId: string) =>
    q<Sample>(
      `select n.id, n.type::text as type, n.patient_id, n.redirect_to, n.category, p.demo_space as patient_space
         from user_notifications l
         join notifications n on n.id = l.notification_id
         left join patients p on p.id = n.patient_id
        where l.user_id = $1 and n.source_id = $2`,
      [userId, DEMO_SAMPLE_SOURCE],
    );
  const accountOf = async (userId: string) =>
    (
      await q<{ account_type: string; admin: boolean; space: string | null; email: string }>(
        `select u.account_type, exists (select 1 from admins a where a.user_id = u.id) as admin, u.demo_space as space, u.email
           from users u where u.id = $1`,
        [userId],
      )
    )[0];
  /** The kinds a role's samples hold: every kind it gets that the app keeps as a row. */
  const expectedKinds = (account: { account_type: string; admin: boolean }) =>
    noticeKindsFor(roleOf({ accountType: account.account_type, admin: account.admin })).filter(
      (k) => noticeKind(k).store === "notifications",
    );
  /** Which kind each sample is, by its id. */
  const kindsOf = (userId: string, samples: Sample[]) => {
    const all = Object.fromEntries(
      expectedKinds({ account_type: CLINICIAN, admin: true })
        .concat(expectedKinds({ account_type: TRIAGE, admin: true }))
        .map((k) => [sampleNoticeId(userId, k), k]),
    ) as Record<string, NoticeKindId>;
    return samples.map((s) => all[s.id] ?? `unknown ${s.id}`).sort();
  };

  /** Every check a visitor's samples must pass; answers the kinds they hold. */
  const checkSamples = async (userId: string) => {
    const account = await accountOf(userId);
    const samples = await samplesOf(userId);
    expect(kindsOf(userId, samples)).toEqual([...expectedKinds(account)].sort());
    for (const s of samples) {
      // A patient of the visitor's own space, and the link opens that patient.
      if (s.patient_id) {
        expect(`${s.id}: ${s.patient_space}`).toBe(`${s.id}: ${account.space}`);
        if (s.redirect_to) expect(s.redirect_to).toContain(s.patient_id);
      }
    }
    const thread = samples.find((s) => s.id === sampleNoticeId(userId, "messages.staff_message"))!;
    expect(thread.redirect_to).toBe(`/messages/${sampleThreadId(userId)}`);
    const [chat] = await q<{ participants: string[]; messages: number; members: number }>(
      `select t.participants,
              (select count(*)::int from internal_messages m where m.thread_id = t.id) as messages,
              (select count(*)::int from internal_message_thread_participants p where p.thread_id = t.id) as members
         from internal_message_threads t where t.id = $1`,
      [sampleThreadId(userId)],
    );
    expect(chat.participants.sort()).toEqual([userId, seedId("users", "omar")].sort());
    expect(chat.messages).toBe(1);
    expect(chat.members).toBe(2);
    const lead = samples.find((s) => s.id === sampleNoticeId(userId, "anesthesia.lead_marked"));
    if (lead) {
      expect(lead.redirect_to).toContain(seedId("missions", SAMPLE_MISSION_KEY));
      expect((await q("select 1 from missions where id = $1", [seedId("missions", SAMPLE_MISSION_KEY)])).length).toBe(1);
    }
    return kindsOf(userId, samples);
  };

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    pool = new Pool({ connectionString: url, max: 3 });
    session = await import("./session");
    reset = await import("./reset");
    connection = await import("@/db/connection");
    expect((await q<{ n: number }>("select count(*)::int as n from demo_state"))[0].n).toBe(1);
    await pool.query("update demo_visitors set left_at = now()");
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    await pool?.end();
    await connection?.getPool().end();
  });

  const entered: string[] = [];

  test("a visitor of each role: one sample of each kind the role gets, each opening their own copy", async () => {
    const ways: Array<[string, Parameters<typeof session.enterDemo>[0]]> = [
      ["triage, without admin rights", kind("triage", false)],
      ["triage, with admin rights", kind("triage", true)],
      ["a released build's admin", "admin"],
      ["a clinician", kind("doctor", false, "Spine")],
      ["a clinician with admin rights", kind("doctor", true, "Foot & Ankle")],
      ["a released build's doctor", "doctor"],
    ];
    const seen = new Map<string, string[]>();
    for (const [label, wanted] of ways) {
      const entry = await enter(wanted);
      entered.push(entry.user.id);
      seen.set(label, await checkSamples(entry.user.id));
    }
    // The roles differ where they should.
    expect(seen.get("triage, without admin rights")).toContain("patient.intake_form");
    expect(seen.get("triage, without admin rights")).not.toContain("admin.new_signup");
    expect(seen.get("triage, with admin rights")).toContain("admin.new_signup");
    expect(seen.get("a clinician")).toContain("case_list.put_on");
    expect(seen.get("a clinician")).not.toContain("patient.intake_form");
    expect(seen.get("a clinician with admin rights")).toContain("anesthesia.list_changed");
  });

  test("no sample names another visitor's patient or chat", async () => {
    const rows = await q<{ user_id: string; user_space: string | null; patient_space: string | null; redirect_to: string | null }>(
      `select l.user_id, u.demo_space as user_space, p.demo_space as patient_space, n.redirect_to
         from user_notifications l
         join users u on u.id = l.user_id
         join notifications n on n.id = l.notification_id
         left join patients p on p.id = n.patient_id
        where n.source_id = $1`,
      [DEMO_SAMPLE_SOURCE],
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      if (r.patient_space !== null) expect(r.patient_space).toBe(r.user_space);
      for (const other of entered.filter((id) => id !== r.user_id)) {
        expect(r.redirect_to ?? "").not.toContain(sampleThreadId(other));
      }
    }
    // Each sample row is one account's.
    const shared = await q(
      `select n.id from notifications n join user_notifications l on l.notification_id = n.id
        where n.source_id = $1 group by n.id having count(*) > 1`,
      [DEMO_SAMPLE_SOURCE],
    );
    expect(shared).toEqual([]);
  });

  test("entering again with admin rights: that role's samples come, the others stay", async () => {
    const first = await enter(kind("triage", false));
    const key = first.visitor;
    const before = await checkSamples(first.user.id);
    expect(before).not.toContain("admin.new_signup");
    const again = await enter(kind("triage", true), key);
    expect(again.user.id).toBe(first.user.id);
    const after = await checkSamples(first.user.id);
    expect(after).toContain("admin.new_signup");
    for (const k of before) expect(after).toContain(k);
    // And back: the admin kinds go again.
    await enter(kind("triage", false), key);
    expect(await checkSamples(first.user.id)).toEqual(before);
  });

  test("a reset gives the kept visitors their samples and their staff chat back", async () => {
    const kept = entered.slice(0, 3);
    const counts = await Promise.all(kept.map(async (id) => (await samplesOf(id)).length));
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    for (const [i, id] of kept.entries()) {
      expect((await samplesOf(id)).length).toBe(counts[i]);
      await checkSamples(id);
    }
  });
});
