// A demo visitor's own account and the specialties it may be given (lib/specialties/assign.ts,
// `checkPersonSpecialties(..., { ownSetup: true })`): a visitor who answered "Telehealth" is
// offered the Medicine fields on their profile, so a save of one passes for their own space's
// accounts; the server's own fields still decide for everyone else, for the entry and off a demo.
//
// Runs only when SPECIALTY_OWN_SETUP_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker). IT RESETS THE WHOLE DATABASE it is pointed at: a throwaway copy only, and one of
// its own (it ends the app's connection pool when it finishes). It sets DEMO_MODE for this
// process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { seedId } from "@/lib/demo/seed";

const url = process.env.SPECIALTY_OWN_SETUP_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("a telehealth visitor's own specialties, on a scratch database", () => {
  let pool: Pool;
  let assign: typeof import("./assign");
  let setup: typeof import("@/lib/demo/visitorSetup");
  let config: typeof import("@/lib/demo/config");
  let db: (typeof import("@/db/connection"))["db"];
  const demoModeBefore = process.env.DEMO_MODE;
  const reviewerBefore = process.env.DEMO_REVIEWER_PASSWORD;
  const CARDIOLOGY = "Cardiology";
  const SPINE = "Spine";
  let visitorAdmin = "";

  const notOnTheList = (name: string) => `"${name}" is not on this organization's list of specialties`;

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    // The reset seeds the reviewer account only with a password; any throwaway value will do.
    process.env.DEMO_REVIEWER_PASSWORD = `own-setup-test-${Date.now()}`;
    pool = new Pool({ connectionString: url, max: 2 });
    assign = await import("./assign");
    setup = await import("@/lib/demo/visitorSetup");
    config = await import("@/lib/demo/config");
    ({ db } = await import("@/db/connection"));
    const reset = await import("@/lib/demo/reset");
    await pool.query("update demo_visitors set left_at = now()");
    await pool.query(
      "update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1",
    );
    expect((await reset.resetDemo()).outcome).toBe("reset");
    const session = await import("@/lib/demo/session");
    const entry = await session.enterDemo("admin", "198.51.100.21", null);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    visitorAdmin = entry.user.id;
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    if (reviewerBefore === undefined) delete process.env.DEMO_REVIEWER_PASSWORD;
    else process.env.DEMO_REVIEWER_PASSWORD = reviewerBefore;
    config.clearDemoCache();
    setup.clearSetupCache();
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("not answered (surgical missions): the server's own fields, with or without ownSetup", async () => {
    setup.clearSetupCache();
    expect(await assign.checkPersonSpecialties(db, visitorAdmin, [CARDIOLOGY], { ownSetup: true })).toMatchObject({
      ok: false,
      message: notOnTheList(CARDIOLOGY),
    });
    expect(await assign.checkPersonSpecialties(db, visitorAdmin, [SPINE], { ownSetup: true })).toEqual({
      ok: true,
      value: [SPINE],
    });
  });

  test("telehealth: the visitor's own account may be given a Medicine specialty from the profile", async () => {
    expect((await setup.writeVisitorSetup(visitorAdmin, "telehealth")).ok).toBe(true);
    setup.clearSetupCache();
    expect(await assign.checkPersonSpecialties(db, visitorAdmin, [CARDIOLOGY], { ownSetup: true })).toEqual({
      ok: true,
      value: [CARDIOLOGY],
    });
    // The fields telehealth leaves out are not offered to them any more; a name held stays.
    expect(await assign.checkPersonSpecialties(db, visitorAdmin, [SPINE], { ownSetup: true })).toMatchObject({
      ok: false,
      message: notOnTheList(SPINE),
    });
  });

  test("without ownSetup (the entry, new accounts) the server's own fields still decide", async () => {
    expect(await assign.checkPersonSpecialties(db, visitorAdmin, [CARDIOLOGY])).toMatchObject({
      ok: false,
      message: notOnTheList(CARDIOLOGY),
    });
    expect(await assign.checkPersonSpecialties(db, null, [CARDIOLOGY], { ownSetup: true })).toMatchObject({ ok: false });
  });

  test("a seeded account (no space) keeps the server's own fields", async () => {
    expect(await assign.checkPersonSpecialties(db, seedId("users", "sara"), [CARDIOLOGY], { ownSetup: true })).toMatchObject({
      ok: false,
      message: notOnTheList(CARDIOLOGY),
    });
  });

  test("off a demo nothing is narrowed", async () => {
    delete process.env.DEMO_MODE;
    config.clearDemoCache();
    setup.clearSetupCache();
    try {
      expect(await setup.setupOfPerson(visitorAdmin)).toBeNull();
      expect(await assign.checkPersonSpecialties(db, visitorAdmin, [CARDIOLOGY], { ownSetup: true })).toMatchObject({
        ok: false,
        message: notOnTheList(CARDIOLOGY),
      });
    } finally {
      process.env.DEMO_MODE = "true";
      config.clearDemoCache();
    }
  });
});
