// The two-administrator reset and the organization setting against a real
// database (lib/twoFactorResetPolicy.ts). Runs only with
// RECOVERY_TEST_DATABASE_URL pointing at a migrated, seeded scratch database
// (scripts/seed-demo.ts). It changes the seeded accounts "sara" (the person)
// and "karim" (made an administrator for the test), the staff bot settings and
// the organization setting, and puts them back at the end.
//
//   RECOVERY_TEST_DATABASE_URL=postgres://... bun test lib/twoFactorResetPolicy.db.test.ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.RECOVERY_TEST_DATABASE_URL;

describe.skipIf(!url)("two-factor reset setting and requests (database)", () => {
  let lib: typeof import("./twoFactorResetPolicy");
  let codes: typeof import("./recoveryCodes");
  let notices: typeof import("./staff-bot/accountNotices");
  let pool: import("pg").Pool;
  const id: Record<string, string> = {};
  let settingsBefore: { enabled: boolean; bot_id: string | null } | null = null;

  const one = async <T>(text: string, values: unknown[] = []): Promise<T> =>
    (await pool.query(text, values)).rows[0] as T;
  const setPolicy = (p: string) =>
    pool.query(
      `insert into organization_profile (id, two_factor_reset_policy) values (1, $1)
       on conflict (id) do update set two_factor_reset_policy = $1`,
      [p],
    );
  const deliveries = async (userId: string, kind: string) =>
    (
      await pool.query(
        "select text, target_path from notification_deliveries where user_id = $1 and kind = $2",
        [userId, kind],
      )
    ).rows as { text: string; target_path: string | null }[];

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    // Keep real mail and bot keys out of the test.
    process.env.RESEND_API_KEY = "";
    lib = await import("./twoFactorResetPolicy");
    codes = await import("./recoveryCodes");
    notices = await import("./staff-bot/accountNotices");
    const { getPool } = await import("@/db/connection");
    pool = getPool();
    for (const name of ["amira", "omar", "karim", "sara", "james"]) {
      id[name] = (
        await one<{ id: string }>("select id from users where email = $1", [
          `${name}@demo.firstline.local`,
        ])
      ).id;
    }
    await pool.query(
      `insert into admins (user_id, first_name, last_name, email)
       values ($1, 'Karim', 'Test', 'karim@demo.firstline.local') on conflict (user_id) do nothing`,
      [id.karim],
    );
    await pool.query("delete from two_factor_reset_requests where user_id = $1", [id.sara]);
    await pool.query("delete from two_factor_recovery_codes where user_id = $1", [id.sara]);
    await pool.query("delete from notification_deliveries where user_id = any($1)", [
      [id.sara, id.omar, id.karim, id.amira],
    ]);
    // A staff bot that is switched on, with sara and omar linked to it.
    settingsBefore = await one("select enabled, bot_id from staff_bot_settings where id = 1");
    await pool.query(
      `insert into staff_bot_settings (id, enabled, bot_id) values (1, true, 4242)
       on conflict (id) do update set enabled = true, bot_id = 4242`,
    );
    await pool.query(
      "delete from staff_bot_links where user_id = any($1) or telegram_user_id = any($2)",
      [[id.sara, id.omar], [9100001, 9100002]],
    );
    await pool.query(
      `insert into staff_bot_links (user_id, telegram_user_id, chat_id, bot_id, status)
       values ($1, 9100001, 9100001, 4242, 'active'), ($2, 9100002, 9100002, 4242, 'active')`,
      [id.sara, id.omar],
    );
  });

  afterAll(async () => {
    if (!pool) return;
    await setPolicy("any_admin");
    await pool.query("delete from admins where user_id = $1", [id.karim]);
    await pool.query("delete from staff_bot_links where user_id = any($1)", [[id.sara, id.omar]]);
    await pool.query("update staff_bot_settings set enabled = $1, bot_id = $2 where id = 1", [
      settingsBefore?.enabled ?? false,
      settingsBefore?.bot_id ?? null,
    ]);
  });

  test("the setting is \"any_admin\" until changed", async () => {
    await setPolicy("any_admin");
    expect(await lib.getTwoFactorResetPolicy()).toBe("any_admin");
    const asked = await lib.askForReset({ adminId: id.amira, userId: id.sara });
    expect(asked).toMatchObject({ ok: false, status: 409 });
  });

  test("two admins: ask, the others are told, a second admin approves, the asker makes the code", async () => {
    await setPolicy("two_admins");
    await pool.query(
      `insert into totp_credentials (user_id, encrypted_secret, encryption_iv, encryption_tag, is_active, is_verified)
       values ($1, 'x', 'x', 'x', true, true)`,
      [id.sara],
    );
    expect((await codes.loadAdminResetFacts(id.sara)).hasAuthenticator).toBe(true);

    const { t: started } = await one<{ t: Date }>("select clock_timestamp() as t");
    const asked = await lib.askForReset({ adminId: id.amira, userId: id.sara });
    if (!asked.ok) throw new Error(asked.error);
    expect(asked.value.request.status).toBe("pending");
    expect(asked.value.request.canDecide).toBe(false);
    expect(asked.value.notified).toBe(2); // omar and karim, not amira, not sara

    // In the app for omar and karim, with a link to the person's admin section.
    const inApp = await pool.query(
      `select un.user_id, n.redirect_to from user_notifications un
       join notifications n on n.id = un.notification_id
       where n.subject = 'A two-factor reset needs your approval' and n.created_at >= $1`,
      [started],
    );
    expect(new Set(inApp.rows.map((r) => r.user_id))).toEqual(new Set([id.omar, id.karim]));
    expect(inApp.rows[0].redirect_to).toBe(lib.resetSectionPath("sara@demo.firstline.local"));
    // And in the staff bot for omar, who is linked; the button leads to the same place.
    const bot = await deliveries(id.omar, "two_factor_reset_request");
    expect(bot).toHaveLength(1);
    expect(bot[0].target_path).toBe(lib.resetSectionPath("sara@demo.firstline.local"));
    expect(bot[0].text).not.toContain("sara");

    // Only one open request per person.
    expect(await lib.askForReset({ adminId: id.karim, userId: id.sara })).toMatchObject({
      ok: false,
      status: 409,
    });

    // The asker can't approve, nor can the person.
    const requestId = asked.value.request.id;
    expect(await lib.decideRequest({ adminId: id.amira, requestId, approve: true })).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(await lib.decideRequest({ adminId: id.sara, requestId, approve: true })).toMatchObject({
      ok: false,
      status: 403,
    });
    // Nobody makes a code before approval.
    expect(await lib.makeResetCode({ adminId: id.amira, requestId })).toMatchObject({
      ok: false,
      status: 409,
    });

    const seen = await lib.latestRequestView(id.sara, id.omar);
    expect(seen?.canDecide).toBe(true);

    const approved = await lib.decideRequest({ adminId: id.omar, requestId, approve: true });
    if (!approved.ok) throw new Error(approved.error);
    expect(approved.value.status).toBe("approved");
    expect(approved.value.decidedBy?.id).toBe(id.omar);
    // A second answer doesn't count.
    expect(await lib.decideRequest({ adminId: id.karim, requestId, approve: false })).toMatchObject({
      ok: false,
      status: 409,
    });

    // The reset happened: authenticator off, a code waits, sara told in Telegram.
    const facts = await codes.loadAdminResetFacts(id.sara);
    expect(facts.hasAuthenticator).toBe(false);
    expect(facts.pendingReset).not.toBeNull();
    const told = await deliveries(id.sara, "account_notice");
    expect(told).toHaveLength(1);
    expect(told[0].text).toContain("reset your two-factor sign-in");
    expect(told[0].text).toContain("tell an administrator straight away");

    // karim is neither the asker nor the approver.
    expect(await lib.makeResetCode({ adminId: id.karim, requestId })).toMatchObject({
      ok: false,
      status: 403,
    });
    const made = await lib.makeResetCode({ adminId: id.amira, requestId });
    if (!made.ok) throw new Error(made.error);
    expect(made.value.code).toMatch(/^[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/);
    // Once only.
    expect(await lib.makeResetCode({ adminId: id.omar, requestId })).toMatchObject({
      ok: false,
      status: 409,
    });
    // The code works at sign-in, once.
    expect((await codes.redeemRecoveryCode(id.sara, made.value.code))?.setUpAgain).toBe(true);
    expect(await codes.redeemRecoveryCode(id.sara, made.value.code)).toBeNull();

    const logs = await pool.query(
      `select changed_by, changes::text as c from user_profile_logs
       where user_id = $1 and changed_at > now() - interval '1 minute' order by changed_at`,
      [id.sara],
    );
    const text = logs.rows.map((r) => r.c).join("\n");
    expect(text).toContain("Asked for a two-factor reset");
    expect(text).toContain("Approved the two-factor reset");
    expect(text).toContain("Made the temporary code");
    expect(text).not.toContain(made.value.code);
  });

  test("declined: nothing is reset and no code can be made", async () => {
    await pool.query("update two_factor_reset_requests set status = 'used' where user_id = $1", [id.sara]);
    const asked = await lib.askForReset({ adminId: id.omar, userId: id.sara });
    if (!asked.ok) throw new Error(asked.error);
    const before = await codes.loadAdminResetFacts(id.sara);
    const declined = await lib.decideRequest({
      adminId: id.karim,
      requestId: asked.value.request.id,
      approve: false,
    });
    expect(declined).toMatchObject({ ok: true, value: { status: "declined" } });
    expect(await codes.loadAdminResetFacts(id.sara)).toEqual(before);
    expect(await lib.makeResetCode({ adminId: id.omar, requestId: asked.value.request.id })).toMatchObject({
      ok: false,
      status: 409,
    });
    const view = await lib.latestRequestView(id.sara, id.omar);
    expect(view?.status).toBe("declined");
    expect(view?.decidedBy?.id).toBe(id.karim);
  });

  test("requests lapse after a day", async () => {
    await pool.query("delete from two_factor_reset_requests where user_id = $1", [id.sara]);
    const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const asked = await lib.askForReset({ adminId: id.amira, userId: id.sara, now: yesterday });
    if (!asked.ok) throw new Error(asked.error);
    expect(
      await lib.decideRequest({ adminId: id.omar, requestId: asked.value.request.id, approve: true }),
    ).toMatchObject({ ok: false, status: 409 });
    expect((await lib.latestRequestView(id.sara, id.omar))?.status).toBe("expired");
    // A new request can be made.
    const again = await lib.askForReset({ adminId: id.amira, userId: id.sara });
    expect(again.ok).toBe(true);
    expect((await lib.openRequests(id.omar)).map((r) => r.user.id)).toContain(id.sara);
    expect(await lib.closeOpenRequests(id.sara)).toBe(1);
    expect(await lib.openRequests(id.omar)).toEqual([]);
  });

  test("off: no requests, no decisions, no codes", async () => {
    await setPolicy("two_admins");
    const asked = await lib.askForReset({ adminId: id.amira, userId: id.sara });
    if (!asked.ok) throw new Error(asked.error);
    await setPolicy("off");
    expect(await lib.getTwoFactorResetPolicy()).toBe("off");
    expect(await lib.askForReset({ adminId: id.omar, userId: id.sara })).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(
      await lib.decideRequest({ adminId: id.omar, requestId: asked.value.request.id, approve: true }),
    ).toMatchObject({ ok: false, status: 403 });
    await lib.closeOpenRequests(id.sara);
  });

  test("account notices go only to people linked to the bot", async () => {
    await pool.query("delete from notification_deliveries where user_id = any($1)", [[id.sara, id.james]]);
    expect(await notices.sendAccountNotice(id.james, "password_reset_link")).toBe(false);
    expect(await deliveries(id.james, "account_notice")).toEqual([]);
    expect(await notices.sendAccountNotice(id.sara, "password_reset_email")).toBe(true);
    const [sent] = await deliveries(id.sara, "account_notice");
    expect(sent.text).toContain("sent a password reset code to your email");
  });

  test("changing the setting is logged and the other administrators are told", async () => {
    await lib.recordPolicyChange({ adminId: id.amira, from: "any_admin", to: "two_admins" });
    const logged = await one<{ c: string }>(
      `select changes::text as c from user_profile_logs where user_id = $1
       order by changed_at desc limit 1`,
      [id.amira],
    );
    expect(logged.c).toContain("twoFactorResetPolicy");
    expect(logged.c).toContain("two_admins");
    const told = await pool.query(
      `select un.user_id from user_notifications un join notifications n on n.id = un.notification_id
       where n.subject = 'Two-factor reset setting changed' and n.created_at > now() - interval '1 minute'`,
    );
    const ids = told.rows.map((r) => r.user_id);
    expect(ids).toContain(id.omar);
    expect(ids).not.toContain(id.amira);
  });
});
