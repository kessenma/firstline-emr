// On a demo, a notification about a patient goes only to the accounts of that patient's space,
// against a real Postgres (lib/demo/notificationSpace.ts; docs/features/demo-per-visitor.md).
//
// One test per writer that picks its recipients by an account type, a specialty or the admins
// and names a patient. Each calls the notification service exactly as its route does, with the
// recipients the route would find, in a database where two visitors and the seeded staff exist
// side by side. Then: nobody holds a notification about a patient outside their own space, and
// every way into the demo still works.
//
// The last tests run on the same rows with the demo switch off: an organization's server gets
// the recipients it always got.
//
// Runs only when DEMO_NOTIFICATION_SPACE_TEST_DATABASE_URL points at a scratch database built
// with `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries
// the demo marker):
//
//   DEMO_NOTIFICATION_SPACE_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/demo/notificationSpace.db.test.ts
//
// IT RESETS THE WHOLE DATABASE it is pointed at, the way a demo server's nightly reset does:
// give it a throwaway copy and nothing else. It sets DEMO_MODE for this process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import type { DemoChoice } from "./entryChoice";
import { seedId } from "./seed";

const url = process.env.DEMO_NOTIFICATION_SPACE_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("who is told about a patient on a demo, on a scratch database", () => {
  let pool: Pool;
  let session: typeof import("./session");
  let reset: typeof import("./reset");
  let config: typeof import("./config");
  let space: typeof import("./notificationSpace");
  let service: typeof import("@/lib/NotificationService");
  let connection: typeof import("@/db/connection");
  const demoModeBefore = process.env.DEMO_MODE;

  const amira = seedId("users", "amira");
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
    accountType: role === "triage" ? TRIAGE : CLINICIAN,
    specialty,
  });
  const enter = async (wanted: Parameters<typeof session.enterDemo>[0], key: string | null = null) => {
    const entry = await session.enterDemo(wanted, address(), key);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    return entry;
  };
  const ids = (rows: Array<{ id: string }>) => rows.map((row) => row.id).sort();
  /** Who holds the notification with these words, as account ids in order. */
  const toldOf = async (message: string) =>
    ids(
      await q<{ id: string }>(
        `select l.user_id as id from user_notifications l join notifications n on n.id = l.notification_id where n.message = $1`,
        [message],
      ),
    );
  /** The other two places the service writes a recipient: the same people, each once. */
  const alsoIn = async (message: string) => ({
    recipients: ids(
      await q<{ id: string }>(
        `select r.user_id as id from notification_recipients r join notifications n on n.id = r.notification_id where n.message = $1`,
        [message],
      ),
    ),
    written: (await one<{ n: number }>("select count(*)::int as n from notifications where message = $1", [message])).n,
  });
  const everyoneOfType = async (accountType: string, authorizedOnly = false) =>
    ids(
      await q<{ id: string }>(
        `select id from users where account_type = $1 and ($2::boolean is false or authorized is true)`,
        [accountType, authorizedOnly],
      ),
    );
  const everyAdmin = async () => ids(await q<{ id: string }>("select user_id as id from admins"));

  // Visitor A: triage with admin rights and a clinician. Visitor B: the same. The seeded staff.
  let triageA = "";
  let doctorA = "";
  let spaceA = "";
  let triageB = "";
  let doctorB = "";
  let registeredByA = "";
  let copyInA = "";
  let seededPatient = "";

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    pool = new Pool({ connectionString: url, max: 3 });
    session = await import("./session");
    reset = await import("./reset");
    config = await import("./config");
    space = await import("./notificationSpace");
    service = await import("@/lib/NotificationService");
    connection = await import("@/db/connection");
    expect((await q<{ n: number }>("select count(*)::int as n from demo_state"))[0].n).toBe(1);
    await pool.query("update demo_visitors set left_at = now()");
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");

    const a = await enter(kind("triage", true));
    triageA = a.user.id;
    doctorA = (await enter(kind("doctor", false, "Foot & Ankle"), a.visitor)).user.id;
    const b = await enter(kind("triage", true));
    triageB = b.user.id;
    doctorB = (await enter(kind("doctor", false, "Foot & Ankle"), b.visitor)).user.id;
    spaceA = (await one<{ s: string }>("select demo_space as s from users where id = $1", [triageA])).s;
    expect((await one<{ s: string }>("select demo_space as s from users where id = $1", [doctorA])).s).toBe(spaceA);

    registeredByA = (
      await one<{ id: string }>(
        `insert into patients (first_name, last_name, created_by_id, status, priority)
         values ('Made-up', 'Toldpatient', $1, 'Pre-Op / Not Cleared', 'Routine') returning id`,
        [triageA],
      )
    ).id;
    seededPatient = (await one<{ id: string }>("select id from patients where demo_space is null order by id limit 1")).id;
    copyInA = (await one<{ id: string }>("select demo_copy_id($1::uuid, $2::uuid) as id", [spaceA, seededPatient])).id;
    expect((await one<{ s: string }>("select demo_space as s from patients where id = $1", [copyInA])).s).toBe(spaceA);
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    await pool?.end();
    await connection?.getPool().end();
  });

  test("the people there are: both visitors and the seeded staff are triage, clinicians of the specialty and admins", async () => {
    const triage = await everyoneOfType(TRIAGE);
    for (const id of [triageA, triageB, amira]) expect(triage).toContain(id);
    const clinicians = await everyoneOfType(CLINICIAN);
    for (const id of [doctorA, doctorB, sara]) expect(clinicians).toContain(id);
    const admins = await everyAdmin();
    for (const id of [triageA, triageB, amira]) expect(admins).toContain(id);
  });

  test("POST /api/patient: a new patient is told to the Triage accounts of the patient's space", async () => {
    const message = "New patient created: Made-up Toldpatient";
    const result = await service.notificationService.sendToAccountType({
      type: "patient_update",
      category: "patient_action",
      message,
      accountType: TRIAGE,
      title: "New Patient",
      patientId: registeredByA,
      redirectTo: `/patient/${registeredByA}`,
      authorizedOnly: false,
    });
    expect(result.totalCount).toBe(1);
    expect(await toldOf(message)).toEqual([triageA]);
    expect(await alsoIn(message)).toEqual({ recipients: [triageA], written: 1 });
  });

  test("POST /api/notifications/specialty-no-doctors: the approved Triage accounts of the patient's space", async () => {
    const message = 'Patient Made-up Toldpatient has been assigned the specialty "Spine" which currently has no clinicians available.';
    const result = await service.notificationService.sendToAccountType({
      type: "specialty_no_doctors",
      category: "patient_action",
      message,
      accountType: TRIAGE,
      title: "Specialty Alert",
      subject: "Specialty Without Clinicians: Spine",
      sourceId: triageA,
      patientId: copyInA,
      redirectTo: `/patient/${copyInA}`,
      authorizedOnly: true,
    });
    expect(result.totalCount).toBe(1);
    expect(await toldOf(message)).toEqual([triageA]);
  });

  test("the intake form (createTriageNotification): the Triage accounts of the patient's space", async () => {
    const { createTriageNotification } = await import("@/utils/notifications/triageNotification");
    const message = "Made-up Toldpatient registered through the intake form.";
    await createTriageNotification({ message, patientId: registeredByA, patientName: "Made-up Toldpatient" });
    expect(await toldOf(message)).toEqual([triageA]);
  });

  test("createNotificationForAccountType and createNotificationForUser: the same rule", async () => {
    const helpers = await import("@/utils/notifications/createNotificationForUsers");
    const toType = "Made-up Toldpatient: a notice to every clinician.";
    await helpers.createNotificationForAccountType({ message: toType, accountType: CLINICIAN, patientId: copyInA });
    expect(await toldOf(toType)).toEqual([doctorA]);
    // One named person of another space is not told about this patient; one of the space is.
    const toOther = "Made-up Toldpatient: a notice to one person elsewhere.";
    await helpers.createNotificationForUser({ userId: doctorB, message: toOther, patientId: copyInA });
    expect(await toldOf(toOther)).toEqual([]);
    expect((await alsoIn(toOther)).written).toBe(0);
    const toOwn = "Made-up Toldpatient: a notice to one person of the space.";
    await helpers.createNotificationForUser({ userId: doctorA, message: toOwn, patientId: copyInA });
    expect(await toldOf(toOwn)).toEqual([doctorA]);
  });

  test("POST /api/notifications (a new case for a specialty): the clinicians of the patient's space", async () => {
    // The route is handed every clinician who holds the specialty, found as
    // /api/user-settings/get-by-specialty finds them.
    const { users } = await import("@/db/schema");
    const { personHoldsSpecialty } = await import("@/lib/specialties/read");
    const { and, eq } = await import("drizzle-orm");
    const holders = ids(
      await connection.db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.accountType, CLINICIAN), personHoldsSpecialty("Foot & Ankle"))),
    );
    for (const id of [doctorA, doctorB, sara]) expect(holders).toContain(id);
    const message = "Made-up Toldpatient: new case requires attention for your specialty: Foot & Ankle.";
    const result = await service.notificationService.send({
      type: "alert",
      message,
      recipientIds: holders,
      title: "New Case for Foot & Ankle",
      subject: "New Case for Foot & Ankle",
      patientId: copyInA,
      redirectTo: `/patient/${copyInA}`,
      sourceId: triageA,
      category: "patient_action",
      pushData: { type: "notification" },
    });
    expect(result.totalCount).toBe(1);
    expect(await toldOf(message)).toEqual([doctorA]);
    expect(await alsoIn(message)).toEqual({ recipients: [doctorA], written: 1 });
  });

  test("POST /api/patient/care-team (two leads): the people of the space among those named, and its admins", async () => {
    const toLeads = "Made-up Toldpatient: multiple clinicians claimed lead for the same patient.";
    await service.notificationService.send({
      type: "alert",
      message: toLeads,
      recipientIds: [doctorA, sara, doctorB],
      title: "Care Team Conflict",
      patientId: copyInA,
      redirectTo: `/patient/${copyInA}`,
    });
    expect(await toldOf(toLeads)).toEqual([doctorA]);
    const toAdmins = "Made-up Toldpatient: care team conflict, resolution needed.";
    const result = await service.notificationService.sendToAdmins({
      type: "alert",
      message: toAdmins,
      title: "Care Team Conflict (Admin)",
      patientId: copyInA,
      redirectTo: `/patient/${copyInA}`,
    });
    expect(result.totalCount).toBe(1);
    expect(await toldOf(toAdmins)).toEqual([triageA]);
  });

  test("sendToSpecialty: the same rule", async () => {
    const message = "Made-up Toldpatient: a notice to a specialty.";
    await service.notificationService.sendToSpecialty({ type: "alert", message, specialty: "Foot & Ankle", patientId: copyInA });
    expect(await toldOf(message)).toEqual([doctorA]);
  });

  test("nobody of the space among the recipients: nothing is written, and the caller hears that nobody was told", async () => {
    const message = "Made-up Toldpatient: a notice with nobody of the space to tell.";
    const result = await service.notificationService.send({
      type: "alert",
      message,
      recipientIds: [sara, amira, triageB, doctorB],
      patientId: registeredByA,
    });
    expect(result.totalCount).toBe(0);
    expect(result.pushSentCount).toBe(0);
    expect(await alsoIn(message)).toEqual({ recipients: [], written: 0 });
  });

  test("a patient without a space (the reviewer's, the seeded ones): only the accounts without a space", async () => {
    const message = "Made-up Seededpatient: a new patient outside every visitor's space.";
    await service.notificationService.sendToAccountType({
      type: "patient_update",
      message,
      accountType: TRIAGE,
      patientId: seededPatient,
      authorizedOnly: false,
    });
    const told = await toldOf(message);
    expect(told).toContain(amira);
    expect(told).not.toContain(triageA);
    expect(told).not.toContain(triageB);
    expect(told).toEqual(
      ids(await q<{ id: string }>("select id from users where account_type = $1 and demo_space is null", [TRIAGE])),
    );
  });

  test("a notification about no patient goes to everyone it went to before", async () => {
    const message = "Made-up notice about no patient, to every admin.";
    const result = await service.notificationService.sendToAdmins({ type: "system_notification", message });
    expect(await toldOf(message)).toEqual(await everyAdmin());
    expect(result.totalCount).toBe((await everyAdmin()).length);
    const toType = "Made-up notice about no patient, to every Triage account.";
    await service.notificationService.sendToAccountType({ type: "alert", message: toType, accountType: TRIAGE, authorizedOnly: false });
    expect(await toldOf(toType)).toEqual(await everyoneOfType(TRIAGE));
  });

  test("the rule itself: the order is kept, a patient that is not found changes nothing", async () => {
    const given = [sara, doctorA, triageB, triageA, doctorA];
    expect(await space.recipientsInPatientsSpace(given, copyInA)).toEqual([doctorA, triageA, doctorA]);
    expect(await space.recipientsInPatientsSpace(given, seededPatient)).toEqual([sara]);
    expect(await space.recipientsInPatientsSpace(given, null)).toEqual(given);
    expect(await space.recipientsInPatientsSpace([], copyInA)).toEqual([]);
    const nobody = (await one<{ id: string }>("select gen_random_uuid() as id")).id;
    expect(await space.recipientsInPatientsSpace(given, nobody)).toEqual(given);
  });

  test("after all of it: nobody holds a notification about a patient outside their space, and everyone can enter", async () => {
    const crossed = await q<{ message: string }>(
      `select n.message
         from user_notifications l
         join notifications n on n.id = l.notification_id
         join patients p on p.id = n.patient_id
         join users u on u.id = l.user_id
        where p.demo_space is distinct from u.demo_space`,
    );
    expect(crossed).toEqual([]);
    // No seeded account holds anything of the made-up patient's.
    expect(
      await q(
        `select n.message from user_notifications l join notifications n on n.id = l.notification_id
           join users u on u.id = l.user_id
          where u.demo_visitor_id is null and n.message like '%Toldpatient%'`,
      ),
    ).toEqual([]);
    for (const wanted of [kind("triage", false), kind("triage", true), "admin", kind("doctor", false, "Foot & Ankle"), "doctor"] as const) {
      const entry = await session.enterDemo(wanted, address(), null);
      expect(entry.ok).toBe(true);
      if (!entry.ok) continue;
      expect(
        await q("select 1 from user_notifications l join notifications n on n.id = l.notification_id where l.user_id = $1 and n.message like '%Toldpatient%'", [
          entry.user.id,
        ]),
      ).toEqual([]);
    }
  });

  describe("the same rows on a server that is not a demo", () => {
    beforeAll(() => {
      delete process.env.DEMO_MODE;
      config.clearDemoCache();
    });
    afterAll(() => {
      process.env.DEMO_MODE = "true";
      config.clearDemoCache();
    });

    test("the rule answers the list it was given, whatever spaces the rows carry", async () => {
      expect(await config.isDemo()).toBe(false);
      const given = [sara, doctorA, triageB, triageA, doctorA];
      expect(await space.recipientsInPatientsSpace(given, copyInA)).toEqual(given);
      expect(await space.recipientsInPatientsSpace(given, registeredByA)).toEqual(given);
      expect(await space.recipientsInPatientsSpace(given, seededPatient)).toEqual(given);
    });

    test("every writer tells everyone it told before", async () => {
      const toTriage = "Not a demo: a new patient, to every Triage account.";
      const first = await service.notificationService.sendToAccountType({
        type: "patient_update",
        category: "patient_action",
        message: toTriage,
        accountType: TRIAGE,
        patientId: registeredByA,
        redirectTo: `/patient/${registeredByA}`,
        authorizedOnly: false,
      });
      expect(await toldOf(toTriage)).toEqual(await everyoneOfType(TRIAGE));
      expect(first.totalCount).toBe((await everyoneOfType(TRIAGE)).length);

      const toApproved = "Not a demo: a specialty without clinicians, to the approved Triage accounts.";
      await service.notificationService.sendToAccountType({ type: "specialty_no_doctors", message: toApproved, accountType: TRIAGE, patientId: copyInA });
      expect(await toldOf(toApproved)).toEqual(await everyoneOfType(TRIAGE, true));

      const toAdmins = "Not a demo: a care team conflict, to every admin.";
      await service.notificationService.sendToAdmins({ type: "alert", message: toAdmins, patientId: copyInA });
      expect(await toldOf(toAdmins)).toEqual(await everyAdmin());

      const toNamed = "Not a demo: a new case, to the people named.";
      const named = [sara, doctorA, doctorB, amira];
      const last = await service.notificationService.send({ type: "alert", message: toNamed, recipientIds: named, patientId: copyInA });
      expect(await toldOf(toNamed)).toEqual([...named].sort());
      expect(last.totalCount).toBe(named.length);
      expect(await alsoIn(toNamed)).toEqual({ recipients: [...named].sort(), written: 1 });
    });
  });
});
