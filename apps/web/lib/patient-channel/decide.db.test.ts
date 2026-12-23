// apps/web/lib/patient-channel/decide.db.test.ts
//
// channelForPatient against a real Postgres (docs/features/patient-portal/phases/1-contract.md):
// on a freshly migrated database (no mission settings rows, organization default Telegram) no
// patient is on the portal, every patient with a Telegram chat is `telegram` and every patient
// without one `none`, as today. Then the settings are switched by hand to show the one query
// reads each fact.
//
// Runs only when PORTAL_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It writes portal
// settings and puts them back; use a throwaway copy.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";

const url = process.env.PORTAL_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("channelForPatient on a migrated, seeded database", () => {
  let pool: Pool;
  let decide: typeof import("./decide");
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    decide = await import("./decide");
    // Back to a fresh install's portal state: the demo seed puts one mission on the portal.
    await q("delete from portal_patient_state");
    await q("delete from portal_mission_settings");
    await q(
      `update portal_settings set default_mode = 'telegram', idle_minutes = 30, max_hours = 12,
         notice_choice = 'plain', notice_based_on = null where id = 'org'`,
    );
  });

  afterAll(async () => {
    await q("delete from portal_patient_state");
    await q("delete from portal_mission_settings");
    await q(
      `insert into portal_settings (id, default_mode, idle_minutes, max_hours, notice_choice)
       values ('org', 'telegram', 30, 12, 'plain')
       on conflict (id) do update set default_mode = 'telegram'`,
    );
    await pool.end();
    // The app's shared pool stays open: other DB test files in the same run still use it.
  });

  test("the migration's defaults: one organization row, Telegram; no mission rows", async () => {
    expect(
      await q("select id, default_mode, idle_minutes, max_hours, notice_choice, notice_based_on from portal_settings"),
    ).toEqual([
      {
        id: "org",
        default_mode: "telegram",
        idle_minutes: 30,
        max_hours: 12,
        notice_choice: "plain",
        notice_based_on: null,
      },
    ]);
    expect(await q("select * from portal_mission_settings")).toEqual([]);
    expect(await q("select * from portal_patient_state")).toEqual([]);
  });

  test("every seeded patient: telegram with a chat, none without, never portal", async () => {
    const rows = await q<{ id: string; chat: boolean }>(
      `select id, coalesce(btrim(telegram_chat_id), '') <> '' as chat from patients order by id`,
    );
    expect(rows.length).toBeGreaterThan(0);
    const counts = { telegram: 0, none: 0, portal: 0 };
    for (const row of rows) {
      const channel = await decide.channelForPatient(row.id);
      counts[channel] += 1;
      expect(channel).toBe(row.chat ? "telegram" : "none");
    }
    expect(counts.portal).toBe(0);
    expect(counts.telegram).toBe(rows.filter((r) => r.chat).length);
    console.log(`seeded patients: ${rows.length}; channels ${JSON.stringify(counts)}`);
  });

  test("an unknown or malformed id is none, without an error", async () => {
    expect(await decide.channelForPatient("00000000-0000-4000-8000-000000000000")).toBe("none");
    expect(await decide.channelForPatient("not-a-uuid")).toBe("none");
    expect(await decide.channelForPatient("")).toBe("none");
  });

  test("the one query reads the mission's mode, the patient's choice and the org default", async () => {
    const [p] = await q<{ id: string; mission_id: string }>(
      `select id, mission_id from patients
        where mission_id is not null and coalesce(btrim(telegram_chat_id), '') <> ''
        order by id limit 1`,
    );
    expect(p).toBeDefined();

    await q(`insert into portal_mission_settings (mission_id, mode) values ($1, 'portal')`, [
      p!.mission_id,
    ]);
    expect(await decide.channelForPatient(p!.id)).toBe("portal");

    await q(`update portal_mission_settings set mode = 'chooser' where mission_id = $1`, [p!.mission_id]);
    expect(await decide.channelForPatient(p!.id)).toBe("telegram");
    await q(`insert into portal_patient_state (patient_id, channel_choice) values ($1, 'portal')`, [p!.id]);
    expect(await decide.channelForPatient(p!.id)).toBe("portal");
    expect(decide.modeFromFacts(await decide.readChannelFacts(p!.id))).toBe("chooser");

    // The organization default does not apply to a patient with a mission.
    await q(`delete from portal_mission_settings where mission_id = $1`, [p!.mission_id]);
    await q(`update portal_settings set default_mode = 'portal' where id = 'org'`);
    expect(await decide.channelForPatient(p!.id)).toBe("telegram");

    // A patient without a mission follows it (made one by hand for this test, then put back).
    await q(`update patients set mission_id = null where id = $1`, [p!.id]);
    try {
      expect(await decide.channelForPatient(p!.id)).toBe("portal");
      // No organization row at all (a demo right after its reset): Telegram.
      await q(`delete from portal_settings`);
      expect(await decide.channelForPatient(p!.id)).toBe("telegram");
    } finally {
      await q(`update patients set mission_id = $2 where id = $1`, [p!.id, p!.mission_id]);
    }
  });
});
