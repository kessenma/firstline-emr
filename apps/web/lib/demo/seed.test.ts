// apps/web/lib/demo/seed.test.ts
//
// The seed without a database: a stand-in transaction records what would be
// inserted. Two fresh databases are compared for real in the checks listed in
// docs/features/demo-mode-testing.md; this keeps the same promises in CI.
import { describe, expect, test } from "bun:test";
import bcrypt from "bcryptjs";
import { getTableName } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ANESTHESIA_RECORD_FEATURE, BETA_FEATURES_ON_IN_DEMO } from "@firstline/shared/beta-features";
import { evaluateChartAccess } from "@firstline/shared/care-team";
import { todayIn } from "@firstline/shared/my-cases";
import { VITAL_SIGNS } from "@firstline/shared/visits";
import { KETAMINE_IV_MG_PER_KG, SAMPLE_DEVICE_ID } from "./anesthesiaSample";
import { MY_CASES_SAMPLE_TIME_ZONE } from "./myCasesSample";
import { WIPE_TABLES } from "./resetPlan";
import {
  DEMO_ADMIN_KEY,
  DEMO_ANESTHESIA_KEY,
  DEMO_DOCTOR_KEY,
  DEMO_ORGANIZATION,
  DEMO_REVIEWER_EMAIL,
  SEED_VERSION,
  seedDemo,
  seedId,
  writeDemoMarker,
  type SeedTx,
} from "./seed";
import { CLINICIAN } from "@firstline/shared/user";
import { builtinSpecialtyIdOfName } from "@/lib/specialties/builtin";
import { SURGICAL_STATUSES } from "@firstline/shared/patient";
import { orgModuleRowId } from "@/lib/orgModuleRowId";
import { NOTICE_ROW_TYPES, noticeKind, noticeLink } from "@firstline/shared/notifications";

type Row = Record<string, unknown>;

/** Records every insert and hands the rows back, as `.returning()` would; and what each update sets. */
function recordingTx() {
  const inserted = new Map<string, Row[]>();
  const updated: Array<{ table: string; set: Row }> = [];
  const done = <T>(value: T) => ({
    then: (resolve: (v: T) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject),
  });
  const tx = {
    insert(table: Parameters<typeof getTableName>[0]) {
      const name = getTableName(table);
      return {
        values(values: Row | Row[]) {
          const rows = Array.isArray(values) ? values : [values];
          inserted.set(name, [...(inserted.get(name) ?? []), ...rows]);
          return {
            ...done(undefined),
            returning: () => Promise.resolve(rows),
            onConflictDoUpdate: () => Promise.resolve(),
          };
        },
      };
    },
    update(table: Parameters<typeof getTableName>[0]) {
      const name = getTableName(table);
      return {
        set: (values: Row) => {
          updated.push({ table: name, set: values });
          return { where: () => Promise.resolve() };
        },
      };
    },
  };
  return { tx: tx as unknown as SeedTx, inserted, updated };
}

const idsOf = (inserted: Map<string, Row[]>) =>
  Object.fromEntries(
    [...inserted].map(([table, rows]) => [table, rows.map((r) => r.id as string).sort()]),
  );

const UUID_V5 = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("seedId", () => {
  test("is a version-5 UUID, the same every time, different per table and key", () => {
    const a = seedId("users", "amira");
    expect(a).toMatch(UUID_V5);
    expect(seedId("users", "amira")).toBe(a);
    expect(seedId("users", "omar")).not.toBe(a);
    expect(seedId("admins", "amira")).not.toBe(a);
  });
});

describe("seedDemo", () => {
  test("every row has an id, and two runs write the same ids", async () => {
    const first = recordingTx();
    const second = recordingTx();
    const shared = { password: { mode: "shared" as const, password: "a-test-password" } };
    const result = await seedDemo(first.tx, shared);
    await seedDemo(second.tx, shared);

    let rows = 0;
    for (const [table, list] of first.inserted) {
      for (const row of list) {
        rows += 1;
        // staff_bot_settings is the one-row table with id 1.
        if (table === "staff_bot_settings") expect(row.id).toBe(1);
        else expect(`${table}: ${UUID_V5.test(String(row.id))}`).toBe(`${table}: true`);
      }
      const ids = list.map((r) => r.id);
      expect(`${table}: ${new Set(ids).size}`).toBe(`${table}: ${ids.length}`);
    }
    expect(first.inserted.size).toBeGreaterThanOrEqual(24);
    expect(rows).toBeGreaterThanOrEqual(136);
    expect(idsOf(second.inserted)).toEqual(idsOf(first.inserted));

    // Ids come from keys, not from the order rows happen to be written in.
    const users = first.inserted.get("users")!;
    expect(users.find((u) => u.email === "amira@demo.firstline.local")!.id).toBe(
      seedId("users", "amira"),
    );
    expect(result.staff.length).toBe(users.length);
    expect(result.patients).toBe(first.inserted.get("patients")!.length);
  });

  test("the accounts a visitor enters as: an admin, and a doctor who is not one", async () => {
    const { tx, inserted } = recordingTx();
    await seedDemo(tx, {
      password: { mode: "random" },
      organization: true,
      anesthesiaRecord: true,
      reviewerPassword: "a-made-up-reviewer-password",
    });
    const users = inserted.get("users")!;
    const adminUserIds = inserted.get("admins")!.map((a) => a.userId);
    const account = (key: string) => users.find((u) => u.id === seedId("users", key))!;

    const admin = account(DEMO_ADMIN_KEY);
    expect(admin.authorized).toBe(true);
    expect(adminUserIds).toContain(admin.id);

    const doctor = account(DEMO_DOCTOR_KEY);
    expect(DEMO_DOCTOR_KEY).not.toBe(DEMO_ADMIN_KEY);
    expect(doctor.accountType).toBe(CLINICIAN);
    expect(doctor.authorized).toBe(true);
    expect(adminUserIds).not.toContain(doctor.id);
    expect(doctor.email).toBe(`${DEMO_DOCTOR_KEY}@demo.firstline.local`);

    // She has charts to open: on the care team of the patient with the sample anesthesia
    // case, and the lead of at least one other patient.
    const [sample] = inserted.get("surgical_cases")!;
    const team = inserted.get("patient_care_team")!.filter((row) => row.userId === doctor.id);
    expect(team.some((row) => row.patientId === sample.patientId)).toBe(true);
    expect(team.some((row) => row.isLead === true && row.patientId !== sample.patientId)).toBe(
      true,
    );
    // The sample case stays the surgeon's: the visitor's doctor did not chart or sign it.
    expect(sample.signedById).not.toBe(doctor.id);

    // The chart of that patient opens for her as it opens on the web and the phone: by the
    // rule the screens apply to the care team copied on the patient row. Her specialty alone
    // would not open it.
    const samplePatient = inserted.get("patients")!.find((p) => p.id === sample.patientId)!;
    const asDoctor = (patient: Row) =>
      evaluateChartAccess({
        accountType: doctor.accountType as string,
        isAdmin: false,
        userId: doctor.id as string,
        userEmail: doctor.email as string,
        doctorSpecialties: doctor.doctorSpecialty as string[],
        patient: patient as unknown as Parameters<typeof evaluateChartAccess>[0]["patient"],
      });
    expect(asDoctor(samplePatient).reason).toBe("allowed-care-team");
    expect(asDoctor({ ...samplePatient, careTeam: [] }).allowed).toBe(false);
  });

  test("the care team copied on each patient row names the people of its care-team rows", async () => {
    const { tx, inserted } = recordingTx();
    await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" }, anesthesiaRecord: true });
    const users = new Map(inserted.get("users")!.map((u) => [u.id, u]));
    const rows = inserted.get("patient_care_team")!;
    const line = (m: Row) => `${m.userId} ${m.role} ${m.isLead}`;

    let copied = 0;
    for (const patient of inserted.get("patients")!) {
      const label = `${patient.firstName} ${patient.lastName}`;
      const copy = patient.careTeam as Row[];
      const own = rows.filter((r) => r.patientId === patient.id);
      // What syncCareTeamToPatient would write for these rows: the same members, no more.
      expect(`${label}: ${copy.map(line).sort()}`).toBe(`${label}: ${own.map(line).sort()}`);
      for (const member of copy) {
        const user = users.get(member.userId)!;
        expect([member.firstName, member.lastName, member.email]).toEqual([
          user.firstName,
          user.lastName,
          user.email,
        ]);
        expect(Object.keys(member).sort()).toEqual(
          ["email", "firstName", "isLead", "lastName", "role", "userId"],
        );
      }
      copied += copy.length;
    }
    // Every care-team row is on some patient's copy: none was left out, none belongs nowhere.
    expect(copied).toBe(rows.length);
    // The members beside a lead are there, and the patient with two leads shows both. The
    // anesthesia clinician is on the sample case's patient and on the one whose case runs.
    const copyOf = (first: string) =>
      (inserted.get("patients")!.find((p) => p.firstName === first)!.careTeam as Row[]).map(
        (m) => `${String(m.email).split("@")[0]} ${m.role}${m.isLead ? " lead" : ""}`,
      );
    expect(copyOf("Mahmoud")).toEqual(["omar surgeon lead", "sara consulting", "rana consulting"]);
    expect(copyOf("Daniel")).toContain("rana consulting");
    expect(copyOf("Gul")).toEqual(["omar surgeon lead", "huda triage"]);
    expect(copyOf("Samir")).toEqual(["james surgeon lead", "omar surgeon lead"]);
  });

  test("shared mode: one password for every account, and it signs in", async () => {
    const { tx, inserted } = recordingTx();
    await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" } });
    const hashes = inserted.get("users")!.map((u) => u.password as string);
    expect(new Set(hashes).size).toBe(1);
    expect(await bcrypt.compare("a-test-password", hashes[0])).toBe(true);
    expect(await bcrypt.compare("firstline-demo", hashes[0])).toBe(false);
  });

  test("random mode: a different password per account, never handed back", async () => {
    const { tx, inserted } = recordingTx();
    const logged: string[] = [];
    const real = { log: console.log, warn: console.warn, error: console.error };
    console.log = console.warn = console.error = (...args: unknown[]) => {
      logged.push(args.map(String).join(" "));
    };
    let result;
    try {
      result = await seedDemo(tx, { password: { mode: "random" } });
    } finally {
      Object.assign(console, real);
    }
    const hashes = inserted.get("users")!.map((u) => u.password as string);
    expect(new Set(hashes).size).toBe(hashes.length);
    for (const hash of hashes) expect(hash.startsWith("$2")).toBe(true);
    // The published script password opens none of them.
    expect(await bcrypt.compare("firstline-demo", hashes[0])).toBe(false);
    // Nothing in the result or the logs could be a password.
    expect(JSON.stringify(result)).not.toContain("password");
    expect(logged).toEqual([]);
  }, 20_000);

  test("the local script's seed has no reviewer and leaves the organization unset", async () => {
    const { tx, inserted } = recordingTx();
    await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" } });
    expect(inserted.has("organization_profile")).toBe(false);
    expect(inserted.get("users")!.some((u) => u.email === DEMO_REVIEWER_EMAIL)).toBe(false);
  });

  test("seeded patients use the surgical status set, the set of a fresh server and of the demo", async () => {
    // The seed is one of the create paths (org-modules F8). It writes no module switch on a
    // fresh server (surgery reads as on) and switches every module on for the demo (D14), so
    // its patients take values of the surgical set only, never the telehealth ones.
    const { tx, inserted } = recordingTx();
    await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" } });
    const statuses = new Set(inserted.get("patients")!.map((p) => p.status as string));
    for (const s of statuses) expect(SURGICAL_STATUSES).toContain(s as (typeof SURGICAL_STATUSES)[number]);
    expect(statuses.size).toBeGreaterThan(1);
  });

  test("a demo server's seed names the made-up organization", async () => {
    const { tx, inserted } = recordingTx();
    await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" }, organization: true });
    const rows = inserted.get("organization_profile")!;
    expect(rows.length).toBe(1);
    expect(rows[0].id).toBe(1);
    expect(rows[0].name).toBe("Firstline Demo Clinic");
    expect(rows[0].name).toBe(DEMO_ORGANIZATION.name);
    expect(String(rows[0].primaryColor)).toMatch(/^#[0-9a-f]{6}$/);
    expect(String(rows[0].secondaryColor)).toMatch(/^#[0-9a-f]{6}$/);
    expect(rows[0].updatedBy).toBe(seedId("users", DEMO_ADMIN_KEY));
    // No logo: nothing is stored on a demo.
    expect(rows[0].logoKeys).toBeUndefined();
    expect(rows[0].logoHash).toBeUndefined();
  });

  /** The tables of the anesthesia record the seed may write, and the ones it must leave empty. */
  const CASE_TABLES = ["surgical_cases", "case_staff", "case_events", "case_doses", "case_fluids", "case_readings", "case_checklist"];
  /** The one assessment before, on the sample case's patient (round 2, phase 1). */
  const ASSESSMENTS = "anesthesia_assessments";
  const NEVER_SEEDED = ["la_limit_tables", "drug_list", "case_templates", "case_controlled_drugs", "patient_clearances"];

  test("the local script's seed leaves the anesthesia record off: no switch, no case, no assessment", async () => {
    const { tx, inserted } = recordingTx();
    await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" } });
    for (const table of ["org_feature_flags", ...CASE_TABLES, ASSESSMENTS, ...NEVER_SEEDED]) {
      expect(`${table}: ${inserted.has(table)}`).toBe(`${table}: false`);
    }
  });

  test("My cases: a demo server's seed writes both missions' case lists, the same ids every run", async () => {
    const first = recordingTx();
    const second = recordingTx();
    const options = { password: { mode: "shared" as const, password: "a-test-password" }, myCases: true };
    await seedDemo(first.tx, options);
    await seedDemo(second.tx, options);
    for (const table of ["mission_case_settings", "mission_roles", "mission_local_staff", "case_assignments", "case_list_drafts", "case_list_publications", "case_room_teams", "team_members"]) {
      const a = first.inserted.get(table)!.map((r) => r.id).sort();
      expect(`${table}: ${a.length > 0}`).toBe(`${table}: true`);
      expect(second.inserted.get(table)!.map((r) => r.id).sort()).toEqual(a);
    }
    const withDay = first.inserted.get("surgical_cases")!.filter((c) => c.plannedOn);
    // Round 2: four finished cases with times (durations) beside the seven planned ones.
    const planned = withDay.filter((c) => c.status === "planned");
    const finished = withDay.filter((c) => c.status === "signed");
    expect(planned).toHaveLength(7);
    expect(finished).toHaveLength(4);
    expect(finished.every((c) => c.startedAt instanceof Date && c.endedAt instanceof Date && c.endedAt > c.startedAt)).toBe(true);
    // The seeded doctor plans Amman; the seeded admin needs no marker (D5).
    const roles = first.inserted.get("mission_roles")!;
    expect(roles.map((r) => r.userId)).toContain(seedId("users", DEMO_DOCTOR_KEY));
    expect(roles.map((r) => r.userId)).not.toContain(seedId("users", DEMO_ADMIN_KEY));
    // Amman has one surgical lead (a label after the name): the lead of the sample patient's care
    // team, who is a member of that mission, as the app asks of anyone an admin marks.
    const amman = seedId("missions", "amman");
    const leads = roles.filter((r) => r.role === "surgical_lead");
    expect(leads.map((r) => r.missionId)).toEqual([amman]);
    const mahmoud = first.inserted.get("patients")!.find((p) => p.firstName === "Mahmoud")!;
    const sampleLead = first.inserted.get("patient_care_team")!.find((m) => m.patientId === mahmoud.id && m.isLead);
    expect(leads[0].userId).toBe(sampleLead!.userId);
    expect(first.inserted.get("team_members")!.some((m) => m.userId === leads[0].userId && m.missionId === amman && !m.leftAt)).toBe(true);
    expect(second.inserted.get("mission_roles")!.find((r) => r.role === "surgical_lead")!.id).toBe(leads[0].id);
    // And one anesthesia lead, so both labels show: a member of Amman who is on no seeded case
    // (the marker lets its holder put anesthesia providers on cases; no seeded list relies on it).
    const anesthesiaLeads = roles.filter((r) => r.role === "anesthesia_lead");
    expect(anesthesiaLeads.map((r) => r.missionId)).toEqual([amman]);
    expect(anesthesiaLeads[0].userId).not.toBe(leads[0].userId);
    expect(first.inserted.get("team_members")!.some((m) => m.userId === anesthesiaLeads[0].userId && m.missionId === amman && !m.leftAt)).toBe(true);
    expect(first.inserted.get("case_assignments")!.some((a) => a.userId === anesthesiaLeads[0].userId && a.missionId === amman)).toBe(false);
    expect(second.inserted.get("mission_roles")!.find((r) => r.role === "anesthesia_lead")!.id).toBe(anesthesiaLeads[0].id);
    // That lead is the seeded anesthesia clinician: the account the entry's Anesthesia field
    // copies, an approved clinician (no admin) who holds the Anesthesia field's one specialty and
    // is on the care team of the patient with the signed sample case.
    expect(anesthesiaLeads[0].userId).toBe(seedId("users", DEMO_ANESTHESIA_KEY));
    const rana = first.inserted.get("users")!.find((u) => u.id === seedId("users", DEMO_ANESTHESIA_KEY))!;
    expect([rana.email, rana.accountType, rana.authorized]).toEqual([
      `${DEMO_ANESTHESIA_KEY}@demo.firstline.local`,
      CLINICIAN,
      true,
    ]);
    // What she holds is rows of user_specialties since the cutover: Anesthesia, and only that.
    expect(
      first.inserted.get("user_specialties")!.filter((h) => h.userId === rana.id).map((h) => [h.specialtyId, h.position]),
    ).toEqual([[builtinSpecialtyIdOfName("Anesthesia"), 0]]);
    expect(first.inserted.get("admins")!.some((r) => r.userId === rana.id)).toBe(false);
    expect(first.inserted.get("patient_care_team")!.some((m) => m.patientId === mahmoud.id && m.userId === rana.id)).toBe(true);
    // Every assignment points at a case and a local staff row the seed wrote.
    const caseIds = new Set(withDay.map((c) => c.id));
    const staffIds = new Set(first.inserted.get("mission_local_staff")!.map((r) => r.id));
    for (const a of first.inserted.get("case_assignments")!) {
      expect(caseIds.has(a.caseId)).toBe(true);
      if (a.localStaffId) expect(staffIds.has(a.localStaffId)).toBe(true);
    }
  });

  test("a demo server's seed writes the module switches, every module on; the local script none", async () => {
    const demo = recordingTx();
    await seedDemo(demo.tx, { password: { mode: "shared", password: "a-test-password" }, organization: true });
    expect(demo.inserted.get("org_modules")).toEqual([{ key: "surgery", id: orgModuleRowId("surgery"), enabled: true }]);
    const local = recordingTx();
    await seedDemo(local.tx, { password: { mode: "shared", password: "a-test-password" } });
    expect(local.inserted.has("org_modules")).toBe(false);
  });

  test("a demo server's seed switches the anesthesia record on, for every visitor", async () => {
    const { tx, inserted } = recordingTx();
    await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" }, anesthesiaRecord: true });
    // One row per feature, keyed by the feature (the table has no id column).
    expect(inserted.get("org_feature_flags")).toEqual(BETA_FEATURES_ON_IN_DEMO.map((key) => ({ key, enabled: true })));
    expect(inserted.get("org_feature_flags")!.map((r) => r.key)).toContain(ANESTHESIA_RECORD_FEATURE);
  });

  test("and writes one signed case on the patient who has a weight, the same rows every time (and, from round 2, a short case beside it)", async () => {
    const first = recordingTx();
    const second = recordingTx();
    const options = { password: { mode: "shared" as const, password: "a-test-password" }, anesthesiaRecord: true };
    await seedDemo(first.tx, options);
    await seedDemo(second.tx, options);
    const { inserted } = first;

    // Round 2 seeds a signed short case on the same patient (held by the test of its own below),
    // so the operation is told from it by its kind: one of each, and no other case.
    const cases = inserted.get("surgical_cases")!;
    expect(cases).toHaveLength(2);
    const operations = cases.filter((c) => c.kind !== "short");
    expect(operations).toHaveLength(1);
    const [sample] = operations;
    const [shortCase] = cases.filter((c) => c.kind === "short");
    const patient = inserted.get("patients")!.find((p) => p.id === sample.patientId)!;
    expect([patient.firstName, patient.lastName]).toEqual(["Mahmoud", "Qasem"]);
    expect(sample.status).toBe("signed");
    expect(sample.signedById).toBe(seedId("users", "omar"));
    expect(sample.missionId).toBe(inserted.get("missions")![0].id);

    // The weight on his chart is the one the dose was worked out from.
    const weights = inserted
      .get("patient_observations")!
      .filter((o) => o.patientId === patient.id && o.code === VITAL_SIGNS.weight.code);
    expect(weights).toHaveLength(1);
    const doses = inserted.get("case_doses")!;
    expect(doses).toHaveLength(1);
    expect(doses[0].dose).toBe(KETAMINE_IV_MG_PER_KG * (weights[0].valueNum as number));
    // He was weighed before the case, and the case was over before the pre-op visit.
    expect((weights[0].effectiveAt as Date).getTime()).toBeLessThan((sample.createdAt as Date).getTime());
    const preOp = inserted.get("patient_encounters")!.find((e) => String(e.reasonText).startsWith("Pre-op"))!;
    expect((sample.signedAt as Date).getTime()).toBeLessThan((preOp.startAt as Date).getTime());

    // Every row belongs to that case, has a seed id, and is the same row on the next run.
    for (const table of CASE_TABLES) {
      const rows = inserted.get(table)!;
      expect(`${table}: ${rows.length > 0}`).toBe(`${table}: true`);
      for (const row of rows) {
        expect(`${table}: ${UUID_V5.test(String(row.id))}`).toBe(`${table}: true`);
        expect(row.patientId).toBe(patient.id);
        // An entry is the operation's, but for the short case's three steps.
        if (table !== "surgical_cases") expect([sample.id, table === "case_events" ? shortCase.id : sample.id]).toContain(row.caseId);
      }
      if (table !== "surgical_cases" && table !== "case_events") expect(rows.every((r) => r.caseId === sample.id)).toBe(true);
      expect(second.inserted.get(table)!.map((r) => r.id)).toEqual(rows.map((r) => r.id));
    }
    expect(inserted.get("case_readings")!.length).toBe(8);
    expect(inserted.get("case_fluids")!.filter((f) => f.status === "entered_in_error")).toHaveLength(1);

    // No limit-table choice (the check stays off until someone picks a table), no lists, no marks.
    for (const table of NEVER_SEEDED) expect(`${table}: ${inserted.has(table)}`).toBe(`${table}: false`);
  });

  test("round 2: where the patient went after the signed case, one signed short case with no dose, and no drip", async () => {
    const first = recordingTx();
    const second = recordingTx();
    const options = { password: { mode: "shared" as const, password: "a-test-password" }, anesthesiaRecord: true };
    await seedDemo(first.tx, options);
    await seedDemo(second.tx, options);
    const { inserted } = first;
    const cases = inserted.get("surgical_cases")!;
    const [sample] = cases.filter((c) => c.kind !== "short");
    const [shortCase] = cases.filter((c) => c.kind === "short");

    // One handoff, on the signed operation, before its signature.
    const handoffs = inserted.get("case_handoffs")!;
    expect(handoffs).toHaveLength(1);
    expect([handoffs[0].caseId, handoffs[0].patientId, handoffs[0].wentTo]).toEqual([sample.id, sample.patientId, "recovery_area"]);
    expect(handoffs[0].receiverUserId).toBeNull();
    expect((handoffs[0].enteredAt as Date).getTime()).toBeLessThan((sample.signedAt as Date).getTime());
    expect(second.inserted.get("case_handoffs")!.map((r) => r.id)).toEqual([handoffs[0].id]);

    // The short case: the same patient and mission, signed before the operation was made.
    expect([shortCase.patientId, shortCase.missionId, shortCase.status, shortCase.shortKind]).toEqual([sample.patientId, sample.missionId, "signed", "line"]);
    expect((shortCase.signedAt as Date).getTime()).toBeLessThan((sample.createdAt as Date).getTime());
    expect(UUID_V5.test(String(shortCase.id))).toBe(true);
    expect(second.inserted.get("surgical_cases")!.map((c) => c.id)).toEqual(cases.map((c) => c.id));
    // Nothing on it but its three steps: no dose, no fluid, no reading, no pause, no staff row, no handoff.
    expect(inserted.get("case_events")!.filter((e) => e.caseId === shortCase.id).map((e) => e.kind)).toEqual(["anesthesia_start", "note", "anesthesia_end"]);
    for (const table of ["case_doses", "case_fluids", "case_readings", "case_checklist", "case_staff", "case_handoffs", "case_controlled_drugs"]) {
      expect(`${table}: ${(inserted.get(table) ?? []).some((r) => r.caseId === shortCase.id)}`).toBe(`${table}: false`);
    }
    // The whole seed still holds one dose line, the cited one.
    expect(inserted.get("case_doses")).toHaveLength(1);

    // No drip, with or without the case lists. One request for anesthesia (Phase 9,
    // lib/demo/anesthesiaRequestSample.ts): for later, open, held by nobody, told to nobody,
    // with its one line of history. It is on another patient than the short case, which
    // would close it.
    for (const more of [{}, { myCases: true }]) {
      const run = recordingTx();
      await seedDemo(run.tx, { ...options, ...more });
      expect(`case_infusion_steps: ${run.inserted.has("case_infusion_steps")}`).toBe("case_infusion_steps: false");
      const requests = run.inserted.get("anesthesia_requests") ?? [];
      expect(requests.map((r) => [r.urgency, r.heldById, r.closedAt, r.caseId, r.recipientCount])).toEqual([["later", null, null, null, 0]]);
      expect(requests[0].patientId).not.toBe(shortCase.patientId);
      expect((run.inserted.get("anesthesia_request_events") ?? []).map((e) => [e.requestId, e.what])).toEqual([[requests[0].id, "asked"]]);
      // The history of the two lists (Phase 6C, lib/demo/anesthesiaListHistorySample.ts): three
      // sample lines, only with the case lists, since two of them name the person the lists
      // mark to lead Amman's anesthesia. One as an admin, two as that lead; a name or a place
      // in the list each. Neither list itself gets a row: the built-in ones stay in use.
      const lines = run.inserted.get("anesthesia_list_changes") ?? [];
      const changed = (l: Record<string, unknown>) => {
        const before = l.before as Record<string, unknown>;
        const after = l.after as Record<string, unknown>;
        return Object.keys(after).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
      };
      expect(lines.map((l) => [l.list, l.change, l.byAs, changed(l)])).toEqual(
        "myCases" in more
          ? [
              ["drug_list", "changed", "admin", ["position"]],
              ["drug_list", "changed", "anesthesia_lead", ["name"]],
              ["case_templates", "changed", "anesthesia_lead", ["position"]],
            ]
          : [],
      );
      if ("myCases" in more) {
        const lead = (run.inserted.get("mission_roles") ?? []).filter((r) => r.role === "anesthesia_lead");
        expect(lead).toHaveLength(1);
        expect(lines.map((l) => [l.byId === lead[0].userId, l.missionId ?? null])).toEqual([[false, null], [true, lead[0].missionId], [true, lead[0].missionId]]);
        for (const l of lines) expect(UUID_V5.test(String(l.id))).toBe(true);
        const again = recordingTx();
        await seedDemo(again.tx, { ...options, ...more });
        expect(again.inserted.get("anesthesia_list_changes")!.map((l) => l.id)).toEqual(lines.map((l) => l.id));
      }
      for (const table of ["drug_list", "case_templates"]) expect(`${table}: ${run.inserted.has(table)}`).toBe(`${table}: false`);
    }
    // A reset wipes both tables the seed now writes or could write, so it can write them again.
    for (const table of ["case_handoffs", "case_infusion_steps", "anesthesia_list_changes"]) expect(`${table}: ${(WIPE_TABLES as readonly string[]).includes(table)}`).toBe(`${table}: true`);
  });

  test("the short case is listed under its day on the case list's clock when the seed writes the lists", async () => {
    const { tx, inserted } = recordingTx();
    await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" }, anesthesiaRecord: true, myCases: true });
    const [shortCase] = inserted.get("surgical_cases")!.filter((c) => c.kind === "short");
    expect(shortCase.plannedOn).toBe(todayIn(MY_CASES_SAMPLE_TIME_ZONE, shortCase.createdAt as Date));
    // It is not one of the planned list's rows: no room, no place on a list, nobody put on it.
    expect([shortCase.room ?? null, shortCase.listPosition ?? null]).toEqual([null, null]);
    expect(inserted.get("case_assignments")!.some((a) => a.caseId === shortCase.id)).toBe(false);
  });

  test("and one assessment before, on the same patient, the same row every time", async () => {
    const first = recordingTx();
    const second = recordingTx();
    const options = { password: { mode: "shared" as const, password: "a-test-password" }, anesthesiaRecord: true };
    await seedDemo(first.tx, options);
    await seedDemo(second.tx, options);
    const rows = first.inserted.get(ASSESSMENTS)!;
    expect(rows).toHaveLength(1);
    const [assessment] = rows;
    const [sample] = first.inserted.get("surgical_cases")!;
    expect(assessment.patientId).toBe(sample.patientId);
    // It belongs to the patient, not to the case: each visitor's copy of the chart carries it.
    expect(assessment.caseId).toBeNull();
    expect(UUID_V5.test(String(assessment.id))).toBe(true);
    expect(second.inserted.get(ASSESSMENTS)!.map((r) => r.id)).toEqual([assessment.id]);
    // Written before the case started, by the seeded surgeon who then operated.
    expect((assessment.happenedAt as Date).getTime()).toBeLessThan((sample.createdAt as Date).getTime());
    expect(assessment.authorId).toBe(sample.createdById);
    // No dose travels with it: the case still has its one cited dose line and nothing more.
    expect(first.inserted.get("case_doses")).toHaveLength(1);
  });

  test("with the case lists, one case of today's Amman list is running: started as the list starts it, rounds and no dose", async () => {
    const first = recordingTx();
    const second = recordingTx();
    const options = { password: { mode: "shared" as const, password: "a-test-password" }, anesthesiaRecord: true, myCases: true };
    const before = Date.now();
    await seedDemo(first.tx, options);
    await seedDemo(second.tx, options);
    const doctor = seedId("users", DEMO_DOCTOR_KEY);
    const amman = seedId("missions", "amman");

    // Start changes the case's row once, and the patient's status.
    const started = first.updated.filter((u) => u.table === "surgical_cases" && u.set.status === "running");
    expect(started).toHaveLength(1);
    const start = started[0].set;
    expect({ mode: start.staffingMode, charting: start.chartingUserId, device: start.chartingDeviceId }).toEqual({ mode: "surgeon_led", charting: doctor, device: SAMPLE_DEVICE_ID });
    expect(start.chartingSince).toEqual(start.startedAt);
    const startedMs = (start.startedAt as Date).getTime();
    expect(before - startedMs).toBeGreaterThan(30 * 60_000);
    expect(before - startedMs).toBeLessThan(90 * 60_000);
    expect(first.updated.filter((u) => u.table === "patients" && u.set.status === "Peri-Op / In Surgery")).toHaveLength(1);
    // The rows the list wrote for the case are as it wrote them: planned, on today's Amman list.
    const signedCase = first.inserted.get("surgical_cases")!.find((c) => c.status === "signed" && !c.plannedOn)!;
    const readings = first.inserted.get("case_readings")!.filter((r) => r.caseId !== signedCase.id);
    const caseId = readings[0].caseId as string;
    const listed = first.inserted.get("surgical_cases")!.find((c) => c.id === caseId)!;
    expect({ status: listed.status, mission: listed.missionId }).toEqual({ status: "planned", mission: amman });
    const onIt = first.inserted.get("case_assignments")!.filter((a) => a.caseId === caseId);
    expect(onIt.some((a) => a.userId === doctor && a.role === "surgeon")).toBe(true);

    // On the record: the people of the list plus a watcher without an account, the start step,
    // and rounds up to a few minutes before the seed ran.
    const staff = first.inserted.get("case_staff")!.filter((s) => s.caseId === caseId);
    expect(staff.filter((s) => s.userId === doctor).map((s) => s.role)).toEqual(["surgeon"]);
    expect(staff.filter((s) => s.role === "watcher").map((s) => s.userId)).toEqual([null]);
    expect(staff.length).toBe(onIt.length + 1);
    const events = first.inserted.get("case_events")!.filter((e) => e.caseId === caseId);
    expect(events.map((e) => e.kind)).toEqual(["anesthesia_start"]);
    expect((events[0].happenedAt as Date).getTime()).toBeGreaterThan(startedMs);
    expect(readings.length).toBeGreaterThanOrEqual(6);
    expect(readings.every((r) => r.caseId === caseId && r.authorId === doctor)).toBe(true);
    const times = readings.map((r) => (r.happenedAt as Date).getTime());
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(times[0]).toBeGreaterThan((events[0].happenedAt as Date).getTime());
    expect(before - times[times.length - 1]).toBeLessThan(15 * 60_000);
    expect(times[times.length - 1]).toBeLessThanOrEqual(Date.now());

    // Nothing else is charted on it: no dose, no fluid, no checklist, no assessment.
    for (const table of ["case_doses", "case_fluids", "case_checklist", "case_controlled_drugs", "anesthesia_assessments"]) {
      expect(`${table}: ${(first.inserted.get(table) ?? []).some((r) => r.caseId === caseId)}`).toBe(`${table}: false`);
    }
    expect(first.inserted.get("case_doses")).toHaveLength(1);

    // The same ids on every run.
    for (const table of ["case_staff", "case_events", "case_readings"]) {
      const ids = (rows: Row[]) => rows.filter((r) => r.caseId === caseId).map((r) => r.id).sort();
      expect(ids(second.inserted.get(table)!)).toEqual(ids(first.inserted.get(table)!));
      for (const row of first.inserted.get(table)!) expect(`${table}: ${UUID_V5.test(String(row.id))}`).toBe(`${table}: true`);
    }
  });

  test("no case is running without the case lists, or without the anesthesia record", async () => {
    for (const options of [{ anesthesiaRecord: true }, { myCases: true }]) {
      const { tx, inserted, updated } = recordingTx();
      await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" }, ...options });
      expect(updated.filter((u) => u.table === "surgical_cases")).toEqual([]);
      expect(updated.filter((u) => u.set.status === "Peri-Op / In Surgery")).toEqual([]);
      expect((inserted.get("case_readings") ?? []).every((r) => (r.happenedAt as Date).getTime() < Date.now() - 86_400_000)).toBe(true);
    }
  });

  test("everything the seed writes for it is wiped by a reset, so the seed can write it again", () => {
    for (const table of ["org_feature_flags", ...CASE_TABLES, ASSESSMENTS, ...NEVER_SEEDED]) {
      expect(`${table}: ${(WIPE_TABLES as readonly string[]).includes(table)}`).toBe(`${table}: true`);
    }
    // And the reset is the caller that asks for it.
    const reset = readFileSync(join(import.meta.dir, "reset.ts"), "utf8");
    expect(reset).toContain("anesthesiaRecord: true");
    const script = readFileSync(join(import.meta.dir, "..", "..", "scripts", "seed-demo.ts"), "utf8");
    expect(script).not.toContain("anesthesiaRecord");
  });

  test("a reviewer password adds one admin account, the same row every time", async () => {
    const first = recordingTx();
    const second = recordingTx();
    const options = {
      password: { mode: "random" as const },
      reviewerPassword: "a-reviewer-test-password",
    };
    await seedDemo(first.tx, options);
    await seedDemo(second.tx, options);

    const reviewers = first.inserted.get("users")!.filter((u) => u.email === DEMO_REVIEWER_EMAIL);
    expect(reviewers.length).toBe(1);
    const reviewer = reviewers[0];
    expect(DEMO_REVIEWER_EMAIL).toBe("reviewer@demo.firstline.local");
    expect(reviewer.id).toBe(seedId("users", "reviewer"));
    expect(reviewer.authorized).toBe(true);
    // Hashed like any other account, and the password opens it.
    expect(String(reviewer.password).startsWith("$2")).toBe(true);
    expect(await bcrypt.compare("a-reviewer-test-password", reviewer.password as string)).toBe(true);
    expect(await bcrypt.compare("firstline-demo", reviewer.password as string)).toBe(false);
    // An admin, with a settings row like every seeded account.
    expect(
      first.inserted.get("admins")!.filter((a) => a.userId === reviewer.id).map((a) => a.id),
    ).toEqual([seedId("admins", "reviewer")]);
    expect(
      first.inserted.get("user_settings")!.filter((s) => s.userId === reviewer.id).length,
    ).toBe(1);
    expect(idsOf(second.inserted)).toEqual(idsOf(first.inserted));

    // One account more than without it, and nothing else differs in the ids.
    const plain = recordingTx();
    await seedDemo(plain.tx, { password: { mode: "random" } });
    expect(first.inserted.get("users")!.length).toBe(plain.inserted.get("users")!.length + 1);
    expect(idsOf(first.inserted).patients).toEqual(idsOf(plain.inserted).patients);
  }, 20_000);

  test("no reviewer password, or an empty one: no reviewer account", async () => {
    for (const reviewerPassword of [undefined, null, ""]) {
      const { tx, inserted } = recordingTx();
      await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" }, reviewerPassword });
      expect(inserted.get("users")!.some((u) => u.email === DEMO_REVIEWER_EMAIL)).toBe(false);
      expect(inserted.get("users")!.some((u) => u.id === seedId("users", "reviewer"))).toBe(false);
    }
  });

  test("notices: stored as their kind in the catalog stores it, none for the accounts visitors copy", async () => {
    const { tx, inserted } = recordingTx();
    await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" } });
    const rows = inserted.get("notifications")!;
    expect(rows.length).toBeGreaterThan(0);
    const byMessage = new Map(rows.map((n) => [String(n.message), n]));
    // The Telegram registration is the intake form's notice (an alert about the patient), not a
    // patient update; the sign-up opens New signups.
    const intake = byMessage.get("New patient registration: Yusuf Saad via Telegram")!;
    expect(intake.type).toBe(noticeKind("patient.intake_form").rowType);
    expect(intake.category).toBe("patient_action");
    expect(intake.redirectTo).toBe(`/patient/${intake.patientId}`);
    const signup = rows.find((n) => n.type === "new_user_signup")!;
    expect(signup.redirectTo).toBe(noticeLink("admin.new_signup"));
    for (const n of rows) expect(NOTICE_ROW_TYPES).toContain(n.type as never);
    // Visitors copy amira and sara: their samples come per visitor (sampleNotices.ts).
    const links = inserted.get("user_notifications")!;
    for (const key of [DEMO_ADMIN_KEY, DEMO_DOCTOR_KEY]) {
      expect(links.filter((l) => l.userId === seedId("users", key))).toEqual([]);
    }
  });

  test("writeDemoMarker records the seed version in demo_state", async () => {
    const { tx, inserted } = recordingTx();
    await writeDemoMarker(tx);
    expect(inserted.get("demo_state")).toEqual([{ id: 1, seedVersion: SEED_VERSION }]);
  });
});

describe("the seed is a library", () => {
  const source = readFileSync(join(import.meta.dir, "seed.ts"), "utf8");

  test("imports nothing from scripts/ and reads no environment", () => {
    // Only what lib/ imports reaches the production image.
    expect(source).not.toMatch(/from\s+["'][^"']*scripts\//);
    expect(source).not.toContain("process.env");
    expect(source).not.toContain("process.exit");
  });

  test("lets the database pick no ids", () => {
    expect(source).not.toContain("randomUUID");
  });

  test("has a version", () => {
    expect(SEED_VERSION.length).toBeGreaterThan(0);
    expect(SEED_VERSION.length).toBeLessThanOrEqual(64); // demo_state.seed_version
  });
});
