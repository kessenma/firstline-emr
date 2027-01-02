/**
 * The made-up demo data: staff in every role, patients across every status
 * and priority, notes, prescriptions, Telegram threads, notifications and
 * admin queues. Used for local demos and the docs screenshots.
 *
 * This is the library. It writes into the transaction it is given and checks
 * nothing about the target: the caller decides whether seeding is safe.
 * scripts/seed-demo.ts is the command-line caller (`pnpm db:seed-demo`) and
 * keeps the safety checks. It imports nothing from scripts/, so it is also
 * part of the production build.
 *
 * Every person, phone number and chat ID here is invented.
 *
 * Medical history (problems, surgeries, family history, allergies, medicines)
 * is seeded as list rows, with the old text columns on `patients` written from
 * them by the same rule lib/clinical/listItems.ts uses (summarize). Visits,
 * vitals and labs are rows of patient_encounters / patient_observations.
 *
 * Not seeded: media files (need object storage), live video rooms and the public
 * prescription links (create a prescription in the app to get those).
 *
 * The anesthesia record is a beta feature, off by default. A demo server has it on
 * (SeedDemoOptions.anesthesiaRecord): the seed then writes its switch, one signed, made-up
 * case with where the patient went after it, the assessment before it, one signed short
 * case with no dose (lib/demo/anesthesiaSample.ts), and one open request for anesthesia on a
 * patient with no case (lib/demo/anesthesiaRequestSample.ts). No drip is seeded. The local
 * script's seed leaves all of it out, as before. With the case lists as well (below), three
 * sample lines of the history of the drug list and the case templates
 * (lib/demo/anesthesiaListHistorySample.ts); the two lists themselves stay the built-in ones.
 *
 * My cases (SeedDemoOptions.myCases, on for a demo server): both missions get a case list
 * (lib/demo/myCasesSample.ts): today's list published and tomorrow in draft at Amman (the
 * seeded doctor is its planner), five planned days at Irbid.
 */
import { noticeKind, type NoticeKindId } from "@firstline/shared/notifications";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { randomBytes } from "crypto";
import { seedId } from "./seedId";
import { DoctorSpecialtyList as S } from "@/data/doctorSpecialty.enum";
import * as t from "@/db/schema";
import { writeOrgProfile } from "@/lib/org/profileWrite";
import { orgModuleRowId } from "@/lib/orgModuleRowId";
import { anesthesiaListHistorySample } from "./anesthesiaListHistorySample";
import { drugSheetSample } from "./drugSheetSample";
import { anesthesiaRequestSample } from "./anesthesiaRequestSample";
import { anesthesiaRunningSample, anesthesiaSampleAssessment, anesthesiaSampleCase, anesthesiaSampleShortCase } from "./anesthesiaSample";
import { MY_CASES_SAMPLE_TIME_ZONE, myCasesSample } from "./myCasesSample";
import { careTeamRoleFor, startStaffRole } from "@firstline/shared/my-cases";
import type { CareTeamMemberJSON } from "@firstline/shared/care-team";
import { builtinProviderKindId } from "@/lib/providerKinds/builtin";
import { builtinSpecialtyIdOfName } from "@/lib/specialties/builtin";
import { planRxItems } from "@/lib/rx/items";
import { BETA_FEATURES_ON_IN_DEMO } from "@firstline/shared/beta-features";
import { ANESTHESIA_SPECIALTY_NAME } from "@firstline/shared/anesthesia";
import { switchedModules } from "@firstline/shared/modules";
import {
  CODE_SYSTEMS,
  LEGACY_COLUMNS,
  NO_KNOWN_ALLERGIES,
  summarize,
  type LegacyColumn,
  type ListItemInput,
} from "@firstline/shared/clinical";
import {
  LOINC_SYSTEM,
  VITAL_SIGNS,
  encounterStatusForCall,
  labByKey,
  type LabKey,
  type ObservationInput,
} from "@firstline/shared/visits";
import { type StoredAccountType, type TrainingStage, CLINICIAN, isClinician, TRIAGE } from "@firstline/shared/user";

export const DEMO_DOMAIN = "demo.firstline.local";

/** The seeded admin a visitor becomes when they enter the demo as "admin". */
export const DEMO_ADMIN_KEY = "amira";

/**
 * The seeded doctor a visitor becomes when they enter the demo as "doctor": an approved Doctor
 * account that is not an admin. She leads one patient, shares a specialty with others, and is
 * on the care team of the patient who has the sample anesthesia case, so that chart opens for
 * her without a question.
 */
export const DEMO_DOCTOR_KEY = "sara";

/**
 * The seeded anesthesia clinician a visitor becomes when they enter the demo as "anesthesia"
 * (the entry's Anesthesia field, lib/demo/info.ts): an approved clinician who holds Anesthesia,
 * leads the Amman mission's anesthesia, and is on the care team of the patient with the signed
 * sample case and of the patient whose case is running, so both charts open without a question.
 */
export const DEMO_ANESTHESIA_KEY = "rana";

/** The private account for app-store reviewers (see SeedDemoOptions.reviewerPassword). */
export const DEMO_REVIEWER_EMAIL = `reviewer@${DEMO_DOMAIN}`;

/**
 * The made-up organization a demo server shows (name and colours). No logo:
 * a logo is a stored file, and nothing is stored on a demo yet.
 */
export const DEMO_ORGANIZATION = {
  name: "Firstline Demo Clinic",
  shortName: "Demo Clinic",
  primaryColor: "#0f766e",
  secondaryColor: "#b45309",
} as const;

/**
 * Names the data below. The reset compares it with demo_state.seed_version
 * and seeds again when they differ, so a deploy that changes the demo data
 * shows up without waiting for the nightly reset.
 *
 * Bumped by hand: change it whenever a row, a key or a value below changes.
 */
export const SEED_VERSION = "2027-01-02.2";

/** The transaction the seed writes into (what `db.transaction()` hands its callback). */
export type SeedTx = Parameters<
  Parameters<NodePgDatabase<typeof t>["transaction"]>[0]
>[0];

export type SeedPassword =
  /** Every staff account gets this password (the local script). */
  | { mode: "shared"; password: string }
  /**
   * Every staff account gets its own long random password, hashed at once
   * and then forgotten: it is never returned and never logged. Nobody can
   * sign in with a password; a demo signs visitors in another way.
   */
  | { mode: "random" };

export interface SeedDemoOptions {
  password: SeedPassword;
  /**
   * Also write the made-up organization (DEMO_ORGANIZATION). The reset of a
   * demo server sets this; the local script leaves the profile unset, as it
   * always has. With it come the demo's module switches (every module on).
   */
  organization?: boolean;
  /**
   * Also switch on the beta features a demo has on for every visitor
   * (BETA_FEATURES_ON_IN_DEMO: the anesthesia record) and write one signed, made-up case, so
   * there is a record to look at. The reset of a demo server sets this; the local script
   * leaves the feature off, as on any organization's server.
   */
  anesthesiaRecord?: boolean;
  /**
   * Also write the two missions' case lists (lib/demo/myCasesSample.ts). The reset of a demo
   * server sets this; the local script only with --my-cases, so its seed holds no case unless
   * asked (the anesthesia record's planned cases live in the same table).
   */
  myCases?: boolean;
  /**
   * When set, also create one admin account, DEMO_REVIEWER_EMAIL, with this
   * password (hashed like any other). The same row with the same id on every
   * run. Unset or empty: no such account.
   */
  reviewerPassword?: string | null;
}

/** What was written, for the caller to report. */
export interface SeedDemoResult {
  staff: Array<{
    key: string;
    email: string;
    accountType: StoredAccountType;
    admin: boolean;
    authorized: boolean | null;
  }>;
  patients: number;
  missionName: string;
  /** Path of the intake form of the patient who hasn't filled it in yet. */
  intakePath: string;
}

// seedId lives in ./seedId.ts (no seed data there, so the profile and list routes can use it).
export { seedId };

/**
 * seedId() for one run of the seed. A key used twice in the same table gets
 * "#2", "#3"… appended, so two rows never share an id and the result is still
 * the same on every run.
 */
function seedIds() {
  const seen = new Map<string, number>();
  return (table: string, key: string) => {
    const name = `${table}:${key}`;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return seedId(table, n === 1 ? key : `${key}#${n}`);
  };
}

const daysAgo = (n: number, hours = 0) =>
  new Date(Date.now() - n * 86_400_000 - hours * 3_600_000);
const daysFromNow = (n: number) => new Date(Date.now() + n * 86_400_000);

/**
 * Record that this database holds the demo data: the demo_state row, the
 * second of the two keys that make a server a demo (lib/demo/config.ts).
 * Call it in the same transaction as seedDemo(), and only for a database
 * that was empty before or is already marked.
 */
export async function writeDemoMarker(db: SeedTx): Promise<void> {
  await db
    .insert(t.demoState)
    .values({ id: 1, seedVersion: SEED_VERSION })
    .onConflictDoUpdate({
      target: t.demoState.id,
      set: { seedVersion: SEED_VERSION, seededAt: new Date() },
    });
}

/**
 * Write the demo data into `db`. Run it inside one transaction, so a failed
 * seed leaves the database as it was, not half-filled.
 *
 * Every row gets an id worked out from its key (seedId), so seeding again
 * writes the same ids. Dates are relative to now.
 */
export async function seedDemo(
  db: SeedTx,
  options: SeedDemoOptions,
): Promise<SeedDemoResult> {
  const id = seedIds();
  const sharedHash =
    options.password.mode === "shared"
      ? await bcrypt.hash(options.password.password, 10)
      : null;
  const passwordHash = async () =>
    sharedHash ?? bcrypt.hash(randomBytes(32).toString("base64url"), 10);

  // The block below keeps the indentation it had inside the script's
  // transaction callback, so edits to the seed data made on other branches
  // still merge.
  {
    // ── Staff ────────────────────────────────────────────────────────────────
    type StaffSeed = {
      key: string;
      firstName: string;
      lastName: string;
      accountType: StoredAccountType;
      specialties?: string[];
      // The kind of care provider and stage the person stated (a built-in key of
      // lib/providerKinds/builtin.ts); left out: not stated.
      kind?: [key: string, stage: TrainingStage];
      gender: "Male" | "Female";
      languages: string[];
      admin?: boolean;
      authorized: boolean | null;
      approvedDaysAgo?: number;
      // A made-up picture (abstract colour art under public/assets/demo/staff, nothing of a
      // real person), so lists show photos and initials side by side. Patients never get one.
      image?: string;
    };
    const staffSeed: StaffSeed[] = [
      {
        key: "amira",
        firstName: "Amira",
        lastName: "Haddad",
        accountType: TRIAGE,
        gender: "Female",
        languages: ["Arabic", "English"],
        admin: true,
        authorized: true,
        approvedDaysAgo: 120,
      },
      {
        key: "omar",
        image: "/assets/demo/staff/omar.png",
        firstName: "Omar",
        lastName: "Khalil",
        accountType: CLINICIAN,
        specialties: [S.TRAUMA, S.HAND],
        kind: ["doctor", "qualified"],
        gender: "Male",
        languages: ["Arabic", "English"],
        admin: true,
        authorized: true,
        approvedDaysAgo: 110,
      },
      {
        key: "sara",
        image: "/assets/demo/staff/sara.png",
        firstName: "Sara",
        lastName: "Nasser",
        accountType: CLINICIAN,
        specialties: [S.FOOT_AND_ANKLE],
        kind: ["doctor", "qualified"],
        gender: "Female",
        languages: ["Arabic", "English", "French"],
        authorized: true,
        approvedDaysAgo: 90,
      },
      {
        key: "youssef",
        firstName: "Youssef",
        lastName: "Darwish",
        accountType: CLINICIAN,
        specialties: [S.SPINE],
        kind: ["doctor", "qualified"],
        gender: "Male",
        languages: ["Arabic", "English"],
        authorized: true,
        approvedDaysAgo: 80,
      },
      {
        key: "lina",
        image: "/assets/demo/staff/lina.png",
        firstName: "Lina",
        lastName: "Mansour",
        accountType: CLINICIAN,
        specialties: [S.PEDIATRICS],
        kind: ["doctor", "in_training"],
        gender: "Female",
        languages: ["Arabic", "English"],
        authorized: true,
        approvedDaysAgo: 60,
      },
      {
        key: "james",
        image: "/assets/demo/staff/james.png",
        firstName: "James",
        lastName: "Whitfield",
        accountType: CLINICIAN,
        specialties: [S.TOTAL_JOINTS_ARTHROPLASTY, S.SPORTS_ARTHROSCOPY],
        kind: ["doctor", "qualified"],
        gender: "Male",
        languages: ["English"],
        authorized: true,
        approvedDaysAgo: 45,
      },
      {
        key: "huda",
        firstName: "Huda",
        lastName: "Saleh",
        accountType: TRIAGE,
        kind: ["nurse", "qualified"],
        gender: "Female",
        languages: ["Arabic", "English", "Farsi"],
        authorized: true,
        approvedDaysAgo: 100,
      },
      {
        key: "karim",
        firstName: "Karim",
        lastName: "Aziz",
        accountType: TRIAGE,
        gender: "Male",
        languages: ["Arabic", "English", "Pashto"],
        authorized: true,
        approvedDaysAgo: 30,
      },
      // The anesthesia clinician (DEMO_ANESTHESIA_KEY): the account the entry's Anesthesia field
      // copies, and Amman's anesthesia lead (lib/demo/myCasesSample.ts). Holds the built-in
      // specialty of the Anesthesia field (lib/specialties/builtin.ts).
      {
        key: "rana",
        firstName: "Rana",
        lastName: "Barakat",
        accountType: CLINICIAN,
        specialties: [ANESTHESIA_SPECIALTY_NAME],
        kind: ["doctor", "qualified"],
        gender: "Female",
        languages: ["Arabic", "English"],
        authorized: true,
        approvedDaysAgo: 70,
      },
      // Admin queues: one waiting for approval, one denied.
      {
        key: "nadia",
        firstName: "Nadia",
        lastName: "Fares",
        accountType: CLINICIAN,
        specialties: [S.ONCOLOGY],
        kind: ["doctor", "student"],
        gender: "Female",
        languages: ["Arabic", "English"],
        authorized: null,
      },
      {
        key: "tom",
        firstName: "Tom",
        lastName: "Becker",
        accountType: CLINICIAN,
        specialties: [S.SPORTS_ARTHROSCOPY],
        gender: "Male",
        languages: ["English", "German"],
        authorized: false,
      },
    ];

    // A person's specialties are rows of their own since the cutover; the seed keeps the
    // names beside each account for the orders and requests it writes below.
    const staff: Record<string, typeof t.users.$inferSelect & { doctorSpecialty: string[] }> = {};
    // What a seeded person or patient holds, as rows: the seed's names are built-in
    // specialties (a test holds that each is one of a field in use), so each row names its
    // specialty by the id every server gives it. The database works the row's own id out from
    // its pair (db/migrations/specialties.sql); the id here only keeps the seed's rule that
    // every row it writes has one.
    const heldRows = (table: string, holder: string, names: readonly string[]) =>
      names.map((specialty, position) => {
        const specialtyId = builtinSpecialtyIdOfName(specialty);
        if (!specialtyId) throw new Error(`The demo seed names a specialty that is not built in: ${specialty}`);
        return { id: id(table, `${holder}:${specialty}`), specialtyId, position };
      });
    for (const s of staffSeed) {
      const [row] = await db
        .insert(t.users)
        .values({
          id: id("users", s.key),
          email: `${s.key}@${DEMO_DOMAIN}`,
          firstName: s.firstName,
          lastName: s.lastName,
          accountType: s.accountType,
          password: await passwordHash(),
          image: s.image ?? null,
          providerKindId: s.kind ? builtinProviderKindId(s.kind[0]) : null,
          trainingStage: s.kind ? s.kind[1] : null,
          languages: s.languages,
          countries: ["Jordan"],
          gender: s.gender,
          authorized: s.authorized,
          approvalDate: s.approvedDaysAgo ? daysAgo(s.approvedDaysAgo) : null,
          denialDate: s.authorized === false ? daysAgo(3) : null,
          lastLogin: s.authorized ? daysAgo(0, 2) : null,
          createdAt: daysAgo(s.approvedDaysAgo ? s.approvedDaysAgo + 1 : 2),
        })
        .returning();
      staff[s.key] = { ...row, doctorSpecialty: [...(s.specialties ?? [])] };
      const held = heldRows("user_specialties", s.key, s.specialties ?? []);
      if (held.length > 0) {
        await db.insert(t.userSpecialties).values(held.map((h) => ({ ...h, userId: row.id })));
      }
      await db.insert(t.userSettings).values({ id: id("user_settings", s.key), userId: row.id });
      if (s.admin) {
        await db.insert(t.admins).values({
          id: id("admins", s.key),
          userId: row.id,
          firstName: row.firstName,
          lastName: row.lastName,
          email: row.email,
          adminStartDate: row.approvalDate ?? new Date(),
        });
      }
    }
    const name = (key: string) =>
      `${staff[key].firstName} ${staff[key].lastName}`;

    // ── Demo servers only: the reviewer account and the organization ─────────
    if (options.reviewerPassword) {
      const [reviewer] = await db
        .insert(t.users)
        .values({
          id: id("users", "reviewer"),
          email: DEMO_REVIEWER_EMAIL,
          firstName: "App",
          lastName: "Reviewer",
          accountType: TRIAGE,
          password: await bcrypt.hash(options.reviewerPassword, 10),
          languages: ["English"],
          countries: ["Jordan"],
          authorized: true,
          approvalDate: daysAgo(30),
          createdAt: daysAgo(31),
        })
        .returning();
      await db
        .insert(t.userSettings)
        .values({ id: id("user_settings", "reviewer"), userId: reviewer.id });
      await db.insert(t.admins).values({
        id: id("admins", "reviewer"),
        userId: reviewer.id,
        firstName: reviewer.firstName,
        lastName: reviewer.lastName,
        email: reviewer.email,
        adminStartDate: reviewer.approvalDate ?? new Date(),
      });
    }
    if (options.organization) {
      await writeOrgProfile(db, { ...DEMO_ORGANIZATION }, staff[DEMO_ADMIN_KEY].id);
      // Organization modules (docs/features/org-modules/README.md, D14): the demo has every
      // module with its own switch on, written as switches so a reset puts them back. Visitors
      // can't move them (the policy blocks the route). Beta modules follow their Beta switch.
      await db.insert(t.orgModules).values(switchedModules().map((key) => ({ key, id: orgModuleRowId(key), enabled: true })));
    }

    // ── Mission ──────────────────────────────────────────────────────────────
    const [mission] = await db
      .insert(t.missions)
      .values({
        id: id("missions", "amman"),
        name: "Amman Orthopedic Mission",
        country: "Jordan",
        city: "Amman",
        description:
          "Two-week surgical mission for refugees and host-community patients. (Demo data.)",
        status: "active",
        startDate: daysAgo(10),
        endDate: daysFromNow(4),
        hospitals: [
          { name: "Al-Amal Field Hospital", visibility: "public" },
          { name: "Northern District Clinic", visibility: "private" },
        ],
        defaultIntakeHospital: "Al-Amal Field Hospital",
        isActiveIntake: true,
        createdBy: staff.amira.id,
      })
      .returning();
    await db.insert(t.missions).values({
      id: id("missions", "irbid"),
      name: "Irbid Follow-up Clinic",
      country: "Jordan",
      city: "Irbid",
      description: "Post-op follow-up visits. (Demo data.)",
      status: "planned",
      startDate: daysFromNow(30),
      endDate: daysFromNow(37),
      hospitals: [{ name: "Irbid Community Clinic", visibility: "public" }],
      createdBy: staff.amira.id,
    });

    // ── Patients ─────────────────────────────────────────────────────────────
    type Status = typeof t.patients.$inferInsert.status;
    type Priority = typeof t.patients.$inferInsert.priority;
    type PatientSeed = {
      firstName: string;
      lastName: string;
      gender: "Male" | "Female";
      age: number;
      city: string;
      language: string;
      complaint: string;
      status: Status;
      priority: Priority;
      specialties: string[];
      telegram?: boolean;
      lead?: string; // staff key of the lead surgeon
      // History told at intake: by the patient on the Telegram form, else by staff at
      // registration. A patient who filled the form and lists no allergy gets the
      // "no known allergies" row (the form's "No" answer).
      history?: ListItemInput[];
      // Rows a clinician (staff key) added to the chart later, e.g. a coded problem.
      recorded?: { by: string; items: ListItemInput[] };
      submitted?: boolean;
    };
    const ICD10CM = CODE_SYSTEMS.icd10cm;
    const isoDaysAgo = (n: number) => daysAgo(n).toISOString().slice(0, 10);
    const patientSeed: PatientSeed[] = [
      {
        firstName: "Mahmoud",
        lastName: "Qasem",
        gender: "Male",
        age: 34,
        city: "Amman",
        language: "Arabic",
        complaint:
          "Right tibia fracture from a fall, swelling and pain when walking.",
        status: "Pre-Op / Not Cleared",
        priority: "Urgent",
        specialties: [S.TRAUMA],
        telegram: true,
        lead: "omar",
        history: [
          { kind: "allergy", text: "Penicillin" },
          { kind: "medication", text: "Paracetamol 1 g as needed" },
        ],
      },
      {
        firstName: "Rania",
        lastName: "Odeh",
        gender: "Female",
        age: 52,
        city: "Zarqa",
        language: "Arabic",
        complaint: "Left knee pain for 3 years, worse on stairs.",
        status: "Pre-Op / Cleared",
        priority: "Moderate",
        specialties: [S.TOTAL_JOINTS_ARTHROPLASTY],
        telegram: true,
        lead: "james",
        history: [{ kind: "medication", text: "Metformin 500 mg twice daily" }],
        recorded: {
          by: "james",
          items: [
            {
              kind: "problem",
              text: "Type 2 diabetes",
              codeSystem: ICD10CM,
              code: "E11.9",
              codeDisplay: "Type 2 diabetes mellitus without complications",
            },
            { kind: "family_history", text: "Type 2 diabetes", relation: "Mother" },
          ],
        },
      },
      {
        firstName: "Ahmad",
        lastName: "Hamdan",
        gender: "Male",
        age: 9,
        city: "Mafraq",
        language: "Arabic",
        complaint: "Clubfoot, previous casting incomplete.",
        status: "Pre-Op / Not Cleared",
        priority: "Routine",
        specialties: [S.PEDIATRICS, S.FOOT_AND_ANKLE],
        telegram: true,
        lead: "lina",
      },
      {
        firstName: "Zahra",
        lastName: "Ahmadi",
        gender: "Female",
        age: 41,
        city: "Amman",
        language: "Farsi",
        complaint: "Low back pain radiating to the left leg, numbness in toes.",
        status: "Peri-Op / In Surgery",
        priority: "Urgent",
        specialties: [S.SPINE],
        telegram: true,
        lead: "youssef",
        history: [{ kind: "allergy", text: "Ibuprofen (rash)" }],
      },
      {
        firstName: "Gul",
        lastName: "Rahimi",
        gender: "Male",
        age: 27,
        city: "Irbid",
        language: "Pashto",
        complaint:
          "Gunshot wound to the right forearm 2 months ago, limited grip.",
        status: "Post-Op / In-Patient",
        priority: "Emergency",
        specialties: [S.HAND, S.TRAUMA],
        telegram: true,
        lead: "omar",
      },
      {
        firstName: "Layla",
        lastName: "Barakat",
        gender: "Female",
        age: 63,
        city: "Salt",
        language: "Arabic",
        complaint: "Right hip pain, difficulty walking more than 100 m.",
        status: "Post-Op / Discharged",
        priority: "Moderate",
        specialties: [S.TOTAL_JOINTS_ARTHROPLASTY],
        telegram: true,
        lead: "james",
        history: [
          { kind: "problem", text: "Hypertension" },
          { kind: "medication", text: "Amlodipine 5 mg daily" },
        ],
        recorded: {
          by: "james",
          items: [
            { kind: "surgery", text: "Right total hip replacement", startDate: isoDaysAgo(12) },
            {
              kind: "medication",
              text: "Enoxaparin 40 mg daily",
              status: "inactive",
              startDate: isoDaysAgo(12),
              endDate: isoDaysAgo(2),
              note: "Stopped at discharge.",
            },
          ],
        },
      },
      {
        firstName: "Yusuf",
        lastName: "Saad",
        gender: "Male",
        age: 19,
        city: "Amman",
        language: "Arabic",
        complaint: "Knee gave way playing football, can't fully straighten it.",
        status: "Pre-Op / Not Cleared",
        priority: "Not Selected",
        specialties: [],
        telegram: true,
      },
      {
        firstName: "Mariam",
        lastName: "Haddad",
        gender: "Female",
        age: 6,
        city: "Jerash",
        language: "Arabic",
        complaint: "Elbow fracture, healed crooked.",
        status: "Pre-Op / Not Cleared",
        priority: "Not Selected",
        specialties: [],
        telegram: true,
      },
      {
        firstName: "Daniel",
        lastName: "Morales",
        gender: "Male",
        age: 38,
        city: "Amman",
        language: "Spanish",
        complaint: "Ankle instability after repeated sprains.",
        status: "Pre-Op / Cleared",
        priority: "Routine",
        specialties: [S.FOOT_AND_ANKLE, S.SPORTS_ARTHROSCOPY],
        telegram: true,
        lead: "sara",
      },
      {
        firstName: "Fatima",
        lastName: "Noori",
        gender: "Female",
        age: 45,
        city: "Zarqa",
        language: "Urdu",
        complaint: "Swelling above the knee, growing over 6 months.",
        status: "Pre-Op / Not Cleared",
        priority: "Urgent",
        specialties: [S.ONCOLOGY],
        telegram: true,
      },
      {
        firstName: "Hassan",
        lastName: "Jaber",
        gender: "Male",
        age: 56,
        city: "Amman",
        language: "Arabic",
        complaint: "Neck pain and weakness in both hands.",
        status: "Pre-Op / Cleared",
        priority: "Moderate",
        specialties: [S.SPINE],
        lead: "youssef",
        recorded: {
          by: "youssef",
          items: [{ kind: "family_history", text: "Rheumatoid arthritis", relation: "Father" }],
        },
      },
      {
        firstName: "Noor",
        lastName: "Khatib",
        gender: "Female",
        age: 30,
        city: "Madaba",
        language: "English",
        complaint: "Carpal tunnel symptoms, night numbness in right hand.",
        status: "Post-Op / Discharged",
        priority: "Routine",
        specialties: [S.HAND],
        lead: "omar",
        recorded: {
          by: "omar",
          items: [{ kind: "surgery", text: "Right carpal tunnel release", startDate: isoDaysAgo(30) }],
        },
      },
      {
        firstName: "Samir",
        lastName: "Awad",
        gender: "Male",
        age: 71,
        city: "Amman",
        language: "Arabic",
        complaint: "Infected hip prosthesis, fever.",
        status: "Post-Op / In-Patient",
        priority: "Emergency",
        specialties: [S.TOTAL_JOINTS_ARTHROPLASTY, S.TRAUMA],
        lead: "james",
        history: [
          { kind: "allergy", text: "Sulfa drugs", reaction: "Hives", severity: "moderate" },
          { kind: "surgery", text: "Left total hip replacement", startDate: "2019-05-14" },
          { kind: "medication", text: "Warfarin", doseText: "5 mg daily", status: "inactive" },
        ],
        recorded: {
          by: "james",
          items: [
            {
              kind: "problem",
              text: "Infected left hip prosthesis",
              codeSystem: ICD10CM,
              code: "T84.52XA",
              codeDisplay:
                "Infection and inflammatory reaction due to internal left hip prosthesis, initial encounter",
            },
            { kind: "medication", text: "Vancomycin", doseText: "1 g IV every 12 hours" },
          ],
        },
      },
      {
        firstName: "Huda",
        lastName: "Yasin",
        gender: "Female",
        age: 12,
        city: "Irbid",
        language: "Arabic",
        complaint: "Curved spine noticed at school screening.",
        status: "Pre-Op / Not Cleared",
        priority: "Routine",
        specialties: [S.PEDIATRICS, S.SPINE],
      },
      {
        firstName: "Omid",
        lastName: "Karimi",
        gender: "Male",
        age: 24,
        city: "Amman",
        language: "Farsi",
        complaint: "Shoulder dislocates when lifting the arm.",
        status: "Pre-Op / Not Cleared",
        priority: "Moderate",
        specialties: [S.SPORTS_ARTHROSCOPY],
      },
      // Telegram patient who hasn't filled in the intake form yet.
      {
        firstName: "",
        lastName: "",
        gender: "Male",
        age: 0,
        city: "",
        language: "Arabic",
        complaint: "",
        status: "Pre-Op / Not Cleared",
        priority: "Not Selected",
        specialties: [],
        telegram: true,
        submitted: false,
      },
    ];

    // Care-team members beside each patient's lead, and one patient with two lead surgeons
    // (admin conflict queue). Listed before the patients are written because a patient row
    // carries a copy of its care team (patients.care_team, which the chart screens and the
    // phone read): the copy and the patient_care_team rows below are built from this one list
    // and the leads, so they name the same people (on a server, syncCareTeamToPatient keeps
    // them so).
    type CareTeamRole = NonNullable<typeof t.patientCareTeam.$inferInsert.role>;
    const extraCareTeam: Array<{
      patient: string; // first name
      user: string; // staff key
      role: CareTeamRole;
      isLead: boolean;
      assignedBy: string; // staff key
    }> = [
      { patient: "Mahmoud", user: "sara", role: "consulting", isLead: false, assignedBy: "omar" },
      { patient: "Gul", user: "huda", role: "triage", isLead: false, assignedBy: "huda" },
      { patient: "Samir", user: "omar", role: "surgeon", isLead: true, assignedBy: "omar" },
      // The anesthesia clinician on the sample case's patient and on the patient whose case is
      // running (Daniel, today's Amman list), so a visitor's anesthesia copy opens both records.
      { patient: "Mahmoud", user: DEMO_ANESTHESIA_KEY, role: "consulting", isLead: false, assignedBy: "omar" },
      { patient: "Daniel", user: DEMO_ANESTHESIA_KEY, role: "consulting", isLead: false, assignedBy: "sara" },
    ];
    const careTeamCopy = (p: PatientSeed) =>
      [
        ...(p.lead ? [{ user: p.lead, role: "surgeon" as CareTeamRole, isLead: true }] : []),
        ...extraCareTeam.filter((m) => m.patient === p.firstName),
      ].map((m) => ({
        userId: staff[m.user].id,
        firstName: staff[m.user].firstName,
        lastName: staff[m.user].lastName,
        email: staff[m.user].email,
        role: m.role,
        isLead: m.isLead,
      }));

    const patients: Array<typeof t.patients.$inferSelect> = [];
    let chat = 900000100;
    for (const [i, p] of patientSeed.entries()) {
      const submitted = p.submitted !== false;
      const created = daysAgo(14 - Math.min(i, 13), i);
      const patientId = id("patients", `${p.firstName} ${p.lastName}`.trim() || "not-yet-registered");

      // History as list rows (what createListItems in lib/clinical/listItems.ts writes), in
      // creation order: what the patient told at intake, then what a clinician added later.
      const told = [...(p.history ?? [])];
      if (submitted && !told.some((h) => h.kind === "allergy")) {
        told.push({
          kind: "allergy",
          text: NO_KNOWN_ALLERGIES.text,
          codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
          code: NO_KNOWN_ALLERGIES.code,
          codeDisplay: NO_KNOWN_ALLERGIES.codeDisplay,
        });
      }
      const listRow = (
        item: ListItemInput,
        k: number,
        source: "patient" | "clinician",
        by: string | null,
        at: Date,
      ) => ({
        id: id("patient_list_items", `${patientId}:${item.kind}:${item.text}`),
        patientId,
        kind: item.kind,
        text: item.text,
        codeSystem: item.codeSystem ?? null,
        code: item.code ?? null,
        codeDisplay: item.codeDisplay ?? null,
        status: item.status ?? ("active" as const),
        startDate: item.startDate ?? null,
        endDate: item.endDate ?? null,
        note: item.note ?? null,
        relation: item.kind === "family_history" ? (item.relation ?? null) : null,
        reaction: item.kind === "allergy" ? (item.reaction ?? null) : null,
        severity: item.kind === "allergy" ? (item.severity ?? null) : null,
        doseText: item.kind === "medication" ? (item.doseText ?? null) : null,
        source,
        recordedById: by ? staff[by].id : null,
        recordedByName: by ? name(by) : null,
        createdAt: new Date(at.getTime() + k * 1000),
        updatedAt: new Date(at.getTime() + k * 1000),
      });
      const listRows = [
        ...told.map((item, k) =>
          p.telegram ? listRow(item, k, "patient", null, created) : listRow(item, k, "clinician", "huda", created),
        ),
        ...(p.recorded?.items ?? []).map((item, k) =>
          listRow(item, k, "clinician", p.recorded!.by, new Date(created.getTime() + 3_600_000)),
        ),
      ];
      const summaries = Object.fromEntries(
        LEGACY_COLUMNS.map((column) => [column, summarize(listRows, column)]),
      ) as Record<LegacyColumn, string | null>;

      const [row] = await db
        .insert(t.patients)
        .values({
          id: patientId,
          firstName: p.firstName || null,
          lastName: p.lastName || null,
          gender: submitted ? p.gender : null,
          dob: submitted
            ? new Date(new Date().getFullYear() - p.age, i % 12, 10 + (i % 15))
            : null,
          phone: submitted
            ? {
                countryCode: "+962",
                phoneNumber: `79000${String(1000 + i * 37).slice(-4)}`,
              }
            : undefined,
          country: submitted ? "Jordan" : null,
          city: p.city || null,
          language: p.language,
          chiefComplaint: p.complaint || null,
          hospital: submitted ? "Al-Amal Field Hospital" : null,
          status: p.status,
          priority: p.priority,
          pmhx: summaries.pmhx,
          pshx: summaries.pshx,
          famhx: summaries.famhx,
          allergies: summaries.allergies,
          currentMeds: summaries.current_meds,
          prevMeds: summaries.prev_meds,
          isPatient: submitted ? p.age >= 16 : null,
          patientRelation: submitted && p.age < 16 ? "Parent" : null,
          genderPreference: submitted ? "No preference" : null,
          telegramChatId: p.telegram ? String(chat++) : null,
          missionId: mission.id,
          hasSubmittedInfo: submitted,
          triagedBy:
            p.specialties.length > 0
              ? {
                  firstName: staff.huda.firstName,
                  lastName: staff.huda.lastName,
                  email: staff.huda.email,
                }
              : undefined,
          careTeam: careTeamCopy(p),
          createdById: p.telegram ? null : staff.huda.id,
          createdAt: created,
          updatedAt: created,
        })
        .returning();
      patients.push(row);
      const heldByPatient = heldRows("patient_specialties", patientId, p.specialties);
      if (heldByPatient.length > 0) {
        await db.insert(t.patientSpecialties).values(heldByPatient.map((h) => ({ ...h, patientId: row.id })));
      }
      if (listRows.length > 0) await db.insert(t.patientListItems).values(listRows);

      if (p.lead) {
        await db.insert(t.patientCareTeam).values({
          id: id("patient_care_team", `${row.id}:${staff[p.lead].id}`),
          patientId: row.id,
          userId: staff[p.lead].id,
          role: "surgeon",
          isLead: true,
          assignedBy: staff.huda.id,
          assignedAt: daysAgo(5),
        });
      }
    }
    const byName = (first: string) =>
      patients.find((p) => p.firstName === first)!;

    // The care-team rows of the members listed above (extraCareTeam), with the ids they always had.
    await db.insert(t.patientCareTeam).values(
      extraCareTeam.map((m) => ({
        id: id("patient_care_team", `${byName(m.patient).id}:${staff[m.user].id}`),
        patientId: byName(m.patient).id,
        userId: staff[m.user].id,
        role: m.role,
        isLead: m.isLead,
        assignedBy: staff[m.assignedBy].id,
      })),
    );
    await db.insert(t.careTeamConflicts).values({
      id: id("care_team_conflicts", byName("Samir").id),
      patientId: byName("Samir").id,
      conflictingUserIds: [staff.james.id, staff.omar.id],
      status: "unresolved",
    });

    // ── Notes ────────────────────────────────────────────────────────────────
    type NoteInsert = typeof t.notes.$inferInsert;
    const noteRows: Array<{
      note: NoteInsert;
      author: string;
      edits: Array<"created" | "updated" | "published">;
    }> = [
      {
        author: "huda",
        edits: ["created", "published"],
        note: {
          patientId: byName("Mahmoud").id,
          email: staff.huda.email,
          noteType: "triage",
          date: daysAgo(6),
          content: {
            triageDetails:
              "Fell from a ladder 10 days ago. Closed fracture on X-ray from local clinic. Neurovascularly intact per patient photos. Needs ortho trauma review this week.",
          },
          draft: false,
        },
      },
      {
        author: "omar",
        edits: ["created", "updated", "published"],
        note: {
          patientId: byName("Mahmoud").id,
          email: staff.omar.email,
          noteType: "subjective",
          date: daysAgo(4),
          content: {
            subjective: "Pain 7/10 on weight bearing, using crutches.",
            objective:
              "Swelling over mid-shaft right tibia, skin intact, distal pulses present.",
            assessment: "Closed mid-shaft tibia fracture, displaced.",
            plan: "Intramedullary nailing on the mission's day 3 list. Pre-op bloods.",
            icd10Codes: [
              {
                code: "S82.201A",
                description:
                  "Fracture of shaft of right tibia, initial encounter",
              },
            ],
          },
          draft: false,
        },
      },
      {
        author: "youssef",
        edits: ["created", "published"],
        note: {
          patientId: byName("Zahra").id,
          email: staff.youssef.email,
          noteType: "procedure",
          date: daysAgo(1),
          content: {
            attendingPhysician: name("youssef"),
            procedureName: "L4-L5 microdiscectomy",
            diagnosis: "L4-L5 disc herniation with left L5 radiculopathy",
            cptCodes: [
              {
                code: "63030",
                description:
                  "Laminotomy with decompression, lumbar, one interspace",
              },
            ],
            notes: "Uncomplicated. Minimal blood loss.",
            plan: "Mobilise tomorrow. Review leg numbness at 2 weeks.",
          },
          draft: false,
        },
      },
      {
        author: "james",
        edits: ["created"],
        note: {
          patientId: byName("Rania").id,
          email: staff.james.email,
          noteType: "blank",
          date: daysAgo(0, 3),
          content: {
            noteField:
              "Cleared by anaesthesia. Discuss implant size with team before listing.",
          },
          draft: true,
        },
      },
      {
        author: "omar",
        edits: ["created", "published"],
        note: {
          patientId: byName("Gul").id,
          email: staff.omar.email,
          noteType: "procedure",
          date: daysAgo(2),
          content: {
            attendingPhysician: name("omar"),
            procedureName: "Tendon transfer, right forearm",
            diagnosis: "Malunion and tendon loss after gunshot wound",
            notes: "Debridement and transfer completed.",
            plan: "Splint 4 weeks, hand therapy referral.",
          },
          draft: false,
        },
      },
    ];
    for (const n of noteRows) {
      const author = staff[n.author];
      const [note] = await db
        .insert(t.notes)
        .values({
          ...n.note,
          id: id("notes", `${n.note.patientId}:${author.id}:${n.note.noteType}`),
          authorId: author.id,
          authorName: name(n.author),
          attendingPhysicianId:
            isClinician(author.accountType) ? author.id : null,
          attendingPhysicianName:
            isClinician(author.accountType) ? name(n.author) : null,
          lastEditorId: author.id,
          lastEditorName: name(n.author),
          lastEditorAccountType: author.accountType,
          createdAt: n.note.date as Date,
          updatedAt: n.note.date as Date,
        })
        .returning();
      for (const [k, editType] of n.edits.entries()) {
        await db.insert(t.noteEdits).values({
          id: id("note_edits", `${note.id}:${editType}`),
          noteId: note.id,
          editorId: author.id,
          editorName: name(n.author),
          editorAccountType: author.accountType,
          editorCareTeamRole:
            isClinician(author.accountType) ? "surgeon" : "triage",
          editType,
          contentSnapshot: n.note.content,
          createdAt: new Date((n.note.date as Date).getTime() + k * 600_000),
        });
      }
    }

    // ── Visits, vitals and labs (OpenEMR plan, Phase 4) ─────────────────────
    // Mahmoud: a fracture clinic visit with a full set of vitals (BP, height and weight, so BMI
    // shows) and a pre-op visit with vitals and the pre-op labs. His SOAP note sits in the first.
    // Rows as lib/visits/service.ts createEncounter / createObservations write them.
    const mahmoud = byName("Mahmoud");
    const visit = async (key: string, at: Date, minutes: number, reasonText: string) => {
      const row = {
        id: id("patient_encounters", `${mahmoud.id}:${key}`),
        patientId: mahmoud.id,
        class: "AMB" as const,
        status: "finished" as const,
        startAt: at,
        endAt: new Date(at.getTime() + minutes * 60_000),
        reasonText,
        missionId: mission.id,
        note: null,
        source: "clinician" as const,
        recordedById: staff.omar.id,
        recordedByName: name("omar"),
      };
      await db.insert(t.patientEncounters).values(row);
      return row;
    };
    const vital = (
      key: keyof typeof VITAL_SIGNS,
      at: Date,
      value: number | null,
      extra: Partial<ObservationInput> = {},
    ): ObservationInput => {
      const def = VITAL_SIGNS[key];
      return {
        category: "vital_signs",
        codeSystem: LOINC_SYSTEM,
        code: def.code,
        codeDisplay: def.display,
        text: def.label,
        valueNum: value,
        unit: def.units[0].ucum,
        effectiveAt: at.toISOString(),
        ...extra,
      };
    };
    const bloodPressure = (at: Date, systolic: number, diastolic: number) => {
      const [sys, dia] = VITAL_SIGNS.blood_pressure.components!;
      return vital("blood_pressure", at, null, {
        components: [
          { code: sys.code, value: systolic, unit: sys.unit.ucum },
          { code: dia.code, value: diastolic, unit: dia.unit.ucum },
        ],
      });
    };
    const labResult = (
      key: LabKey,
      at: Date,
      value: number | string,
      range: string | null = null,
    ): ObservationInput => {
      const def = labByKey(key);
      return {
        category: "laboratory",
        codeSystem: LOINC_SYSTEM,
        code: def.code,
        codeDisplay: def.display,
        text: def.label,
        ...(typeof value === "number"
          ? { valueNum: value, unit: def.unit }
          : { valueText: value }),
        referenceRangeText: range,
        effectiveAt: at.toISOString(),
      };
    };
    const observations = async (encounterId: string, items: ObservationInput[]) => {
      await db.insert(t.patientObservations).values(
        items.map((i) => ({
          id: id("patient_observations", `${encounterId}:${i.code}`),
          patientId: mahmoud.id,
          encounterId,
          category: i.category,
          codeSystem: i.codeSystem ?? null,
          code: i.code ?? null,
          codeDisplay: i.codeDisplay ?? null,
          text: i.text,
          valueNum: i.valueNum ?? null,
          unit: i.unit ?? null,
          valueText: i.valueText ?? null,
          components: i.components ?? null,
          referenceRangeText: i.referenceRangeText ?? null,
          effectiveAt: new Date(i.effectiveAt),
          status: "final" as const,
          note: i.note ?? null,
          source: "clinician" as const,
          recordedById: staff.omar.id,
          recordedByName: name("omar"),
        })),
      );
    };

    // His weight is on the chart once, here; the anesthesia sample case below reads the same number.
    const MAHMOUD_WEIGHT_KG = 81.5;
    const clinicAt = daysAgo(4, 1);
    const clinicVisit = await visit("clinic", clinicAt, 30, "Fracture clinic review, right tibia");
    const vitalsAt = new Date(clinicAt.getTime() + 5 * 60_000);
    await observations(clinicVisit.id, [
      vital("temperature", vitalsAt, 36.8),
      vital("heart_rate", vitalsAt, 84),
      vital("respiratory_rate", vitalsAt, 16),
      bloodPressure(vitalsAt, 128, 82),
      vital("oxygen_saturation", vitalsAt, 98),
      vital("height", vitalsAt, 176),
      vital("weight", vitalsAt, MAHMOUD_WEIGHT_KG),
    ]);
    await db
      .update(t.notes)
      .set({ encounterId: clinicVisit.id })
      .where(
        and(
          eq(t.notes.patientId, mahmoud.id),
          eq(t.notes.noteType, "subjective"),
        ),
      );

    const preOpAt = daysAgo(1, 3);
    const preOpVisit = await visit("pre-op", preOpAt, 45, "Pre-op assessment for intramedullary nailing");
    const preOpVitalsAt = new Date(preOpAt.getTime() + 10 * 60_000);
    const labsAt = new Date(preOpAt.getTime() + 40 * 60_000);
    await observations(preOpVisit.id, [
      vital("temperature", preOpVitalsAt, 37.1),
      vital("heart_rate", preOpVitalsAt, 78),
      bloodPressure(preOpVitalsAt, 124, 80),
      labResult("hba1c", labsAt, 5.4, "4.0-5.6"),
      labResult("hemoglobin", labsAt, 13.9, "13.5-17.5"),
      labResult("wbc", labsAt, 7.2, "4.5-11.0"),
      labResult("platelets", labsAt, 265, "150-400"),
      labResult("inr", labsAt, 1.0, "0.8-1.2"),
      labResult("type_and_screen", labsAt, "O positive, antibody screen negative"),
      labResult("covid_test", labsAt, "Negative"),
    ]);

    // ── Anesthesia record (demo servers only) ───────────────────────────────
    // The switch, on for every visitor, and one finished, signed case on Mahmoud with the
    // assessment before it: after the fracture clinic weighed him, before the pre-op visit for
    // the nailing. No limit-table
    // choice, no drug list and no templates: the built-in drafts are in use and the local
    // anesthetic check stays off until someone picks a table.
    if (options.anesthesiaRecord) {
      await db
        .insert(t.orgFeatureFlags)
        .values(BETA_FEATURES_ON_IN_DEMO.map((key) => ({ key, enabled: true })));
      const sampleInput = {
        id,
        patientId: mahmoud.id,
        weightKg: MAHMOUD_WEIGHT_KG,
        surgeon: { id: staff.omar.id, name: name("omar") },
        missionId: mission.id,
        hospital: "Al-Amal Field Hospital",
        day: daysAgo(3),
        // A short case is listed under its day on the mission's case list's clock, when the
        // seed writes that list (below).
        timeZone: options.myCases ? MY_CASES_SAMPLE_TIME_ZONE : null,
      };
      const sample = anesthesiaSampleCase(sampleInput);
      await db.insert(t.surgicalCases).values(sample.surgicalCase);
      await db.insert(t.caseStaff).values(sample.staff);
      await db.insert(t.caseChecklist).values(sample.checklist);
      await db.insert(t.caseEvents).values(sample.events);
      await db.insert(t.caseReadings).values(sample.readings);
      await db.insert(t.caseDoses).values(sample.doses);
      await db.insert(t.caseFluids).values(sample.fluids);
      // Round 2: where the patient went and who took over, and a signed short case (a line
      // placed, no dose) on the same patient earlier that morning. No drip: no rate is cited.
      await db.insert(t.caseHandoffs).values(sample.handoffs);
      const short = anesthesiaSampleShortCase(sampleInput);
      await db.insert(t.surgicalCases).values(short.surgicalCase);
      await db.insert(t.caseEvents).values(short.events);
      // The assessment before, an hour ahead of that case: the open case's key facts read it.
      await db.insert(t.anesthesiaAssessments).values(anesthesiaSampleAssessment(sampleInput));
      // One open request for anesthesia, for later, on a patient of the mission who has no
      // case: the Theatre list's "Asked for, no case yet" and the chart's card have a line to
      // show. Asked by the patient's lead surgeon; held by nobody; no notice (later sends none).
      const asked = anesthesiaRequestSample({
        id,
        patientId: byName("Gul").id,
        missionId: mission.id,
        askedBy: { id: staff.omar.id, name: name("omar") },
        now: new Date(),
        timeZone: MY_CASES_SAMPLE_TIME_ZONE,
      });
      await db.insert(t.anesthesiaRequests).values(asked.request);
      await db.insert(t.anesthesiaRequestEvents).values(asked.events);
    }

    // ── My cases: the two missions' case lists (lib/demo/myCasesSample.ts) ──────
    if (options.myCases) {
      const person = (key: "amira" | "sara" | "omar" | "james" | "youssef" | "lina" | "huda" | "rana") => ({
        id: staff[key].id,
        name: name(key),
      });
      const mc = myCasesSample({
        id,
        now: new Date(),
        missions: {
          amman: { id: mission.id },
          irbid: { id: seedId("missions", "irbid"), startDate: daysFromNow(30) },
        },
        staff: {
          amira: person("amira"),
          sara: person("sara"),
          omar: person("omar"),
          james: person("james"),
          youssef: person("youssef"),
          lina: person("lina"),
          huda: person("huda"),
          rana: person(DEMO_ANESTHESIA_KEY),
        },
        patients: {
          rania: byName("Rania"),
          daniel: byName("Daniel"),
          mahmoud: byName("Mahmoud"),
          hassan: byName("Hassan"),
          yusuf: byName("Yusuf"),
          mariam: byName("Mariam"),
          fatima: byName("Fatima"),
          omid: byName("Omid"),
          ahmad: byName("Ahmad"),
        },
      });
      await db.insert(t.missionCaseSettings).values(mc.settings);
      await db.insert(t.missionRoles).values(mc.roles);
      await db.insert(t.missionLocalStaff).values(mc.localStaff);
      await db.insert(t.surgicalCases).values(mc.cases);
      await db.insert(t.caseAssignments).values(mc.assignments);
      // D8 (contract: Care team): a live, published assignment puts its person on the patient's
      // care team, as putting someone on a case does in the app. Without it the person's phone
      // holds the chart (reason 'case') while the web's chart rule refuses it. The patient rows'
      // copy of the care team (written above, the same people as the care-team rows) gains them.
      const staffById = new Map(Object.values(staff).map((s) => [s.id, s]));
      type CareTeamCopy = CareTeamMemberJSON[];
      const copies = new Map<string, CareTeamCopy>();
      for (const a of mc.assignments) {
        if (!a.userId || a.state !== "on" || !a.publishedAt || a.removedAt) continue;
        const patient = patients.find((p) => p.id === a.patientId);
        const member = staffById.get(a.userId);
        if (!patient || !member) continue;
        const copy = copies.get(patient.id) ?? [...((patient.careTeam as CareTeamCopy | null) ?? [])];
        copies.set(patient.id, copy);
        if (copy.some((m) => m.userId === a.userId)) continue;
        const place = careTeamRoleFor(a.role, copy.some((m) => m.isLead));
        await db.insert(t.patientCareTeam).values({
          id: id("patient_care_team", `${patient.id}:${a.userId}`),
          patientId: patient.id,
          userId: a.userId,
          role: place.role,
          isLead: place.isLead,
          assignedBy: a.addedById ?? null,
          assignedAt: a.publishedAt,
        });
        copy.push({
          userId: member.id,
          firstName: member.firstName ?? "",
          lastName: member.lastName ?? "",
          email: member.email,
          role: place.role,
          isLead: place.isLead,
        });
      }
      for (const [patientId, copy] of copies) {
        await db.update(t.patients).set({ careTeam: copy }).where(eq(t.patients.id, patientId));
      }
      await db.insert(t.caseListPublications).values(mc.publications);
      await db.insert(t.caseListDrafts).values(mc.drafts);
      await db.insert(t.caseRoomTeams).values(mc.roomTeams);
      for (const plan of mc.clearingPlans) {
        await db
          .update(t.patients)
          .set({ plannedOperation: plan.plannedOperation, plannedMinutes: plan.plannedMinutes })
          .where(eq(t.patients.id, plan.patientId));
      }
      // Mission members (team_members; a trigger keeps users.missions as their copy): who a
      // call for someone to take a case can reach, and who reads and changes a mission's list.
      // Amira is the account a demo visitor's Triage and Admin copies are made from: a member of
      // both, so a visitor's triage copy without admin rights can use My cases too.
      const irbidId = seedId("missions", "irbid");
      const joinedFrom = Date.now() - 7 * 86_400_000;
      let joinedN = 0;
      for (const [key, missionIds] of [
        ["amira", [mission.id, irbidId]],
        ["omar", [mission.id, irbidId]],
        ["sara", [mission.id, irbidId]],
        ["james", [mission.id, irbidId]],
        ["youssef", [mission.id]],
        ["lina", [mission.id, irbidId]],
        // The anesthesia clinician leads Amman's anesthesia: a member of that mission.
        [DEMO_ANESTHESIA_KEY, [mission.id]],
      ] as const) {
        for (const missionId of missionIds) {
          await db.insert(t.teamMembers).values({
            id: id("team_members", `${key}:${missionId === mission.id ? "amman" : "irbid"}`),
            kind: "mission",
            missionId,
            userId: staff[key].id,
            joinedAt: new Date(joinedFrom + joinedN++ * 1000),
            how: "seed",
          });
        }
      }

      // ── A case that is running now (lib/demo/anesthesiaSample.ts) ─────────────
      // With the anesthesia record on: the seeded doctor's case of today's Amman list is started
      // the way Start on the list starts it, and has the "Anesthesia start" step and rounds, so
      // the Theatre list has a line from the record to show. No dose is seeded on it.
      if (options.anesthesiaRecord) {
        const doctor = staff[DEMO_DOCTOR_KEY];
        const planned = mc.cases.find(
          (c) =>
            c.missionId === mission.id &&
            c.status === "planned" &&
            mc.assignments.some((a) => a.caseId === c.id && a.userId === doctor.id && a.role === "surgeon"),
        );
        if (planned?.id) {
          const running = anesthesiaRunningSample({
            id,
            caseId: planned.id,
            patientId: planned.patientId,
            surgeon: { id: doctor.id, name: name(DEMO_DOCTOR_KEY) },
            others: mc.assignments
              .filter((a) => a.caseId === planned.id && a.userId !== doctor.id && a.state === "on" && !a.removedAt)
              .map((a) => ({ userId: a.userId ?? null, name: a.name, role: startStaffRole(a.role) })),
            now: new Date(),
          });
          await db.update(t.surgicalCases).set(running.caseUpdate).where(eq(t.surgicalCases.id, planned.id));
          await db.update(t.patients).set({ status: running.patientStatus }).where(eq(t.patients.id, planned.patientId));
          await db.insert(t.caseStaff).values(running.staff);
          await db.insert(t.caseEvents).values(running.events);
          await db.insert(t.caseReadings).values(running.readings);
        }
        // Three sample lines of the two lists' History: one made as an admin, two as the
        // person marked above to lead Amman's anesthesia. A name or a place in the list each,
        // on made-up rows. Neither list gets a row: the built-in ones stay in use.
        await db.insert(t.anesthesiaListChanges).values(
          anesthesiaListHistorySample({
            id,
            now: new Date(),
            admin: person(DEMO_ADMIN_KEY),
            lead: person(DEMO_ANESTHESIA_KEY),
            missionId: mission.id,
          }),
        );
        // Six made-up rows of Amman's drugs sheet (lib/demo/drugSheetSample.ts): names of the
        // built-in list, what is on site and what is needed as the same person typed it.
        const sheet = drugSheetSample({ id, now: new Date(), lead: person(DEMO_ANESTHESIA_KEY), missionId: mission.id });
        await db.insert(t.missionDrugSheetRows).values(sheet.rows);
        await db.insert(t.missionDrugSheetChanges).values(sheet.changes);
      }
    }

    // ── Medications ──────────────────────────────────────────────────────────
    const medFor = (
      p: (typeof patients)[number],
      drKey: string,
      meds: Array<[string, string, string, string, string]>,
      daysBack: number,
      validated = false,
    ) => ({
      id: id("med_orders", p.id),
      oid: `MO-${p.id.slice(0, 6).toUpperCase()}`,
      doctorSpecialty: staff[drKey].doctorSpecialty?.[0] ?? "",
      prescribingDr: name(drKey),
      drEmail: staff[drKey].email,
      drId: staff[drKey].id,
      orderDate: daysAgo(daysBack),
      patientName: `${p.firstName} ${p.lastName}`,
      patientPhone:
        `${p.phone?.countryCode ?? ""} ${p.phone?.phoneNumber ?? ""}`.trim(),
      patientCity: p.city ?? "",
      patientCountry: p.country ?? "",
      patientId: p.id,
      validated,
      medications: meds.map(
        ([diagnosis, medication, dosage, frequency, quantity], idx) => ({
          _id: `${idx + 1}`,
          diagnosis,
          medication,
          dosage,
          frequency,
          quantity,
        }),
      ),
    });
    await db.insert(t.medOrders).values([
      medFor(
        byName("Mahmoud"),
        "omar",
        [
          ["Tibia fracture", "Enoxaparin", "40 mg", "Once daily", "14"],
          ["Post-op pain", "Paracetamol", "1 g", "Every 6 hours", "40"],
        ],
        2,
      ),
      medFor(
        byName("Gul"),
        "omar",
        [
          [
            "Wound infection prophylaxis",
            "Cefazolin",
            "1 g",
            "Every 8 hours",
            "9",
          ],
        ],
        2,
        true,
      ),
      medFor(
        byName("Samir"),
        "james",
        [
          [
            "Prosthetic joint infection",
            "Vancomycin",
            "15 mg/kg",
            "Every 12 hours",
            "28",
          ],
        ],
        1,
      ),
    ]);

    const rx = (
      p: (typeof patients)[number],
      drKey: string,
      status: "not reviewed" | "partially filled" | "declined" | "completed",
      daysBack: number,
      items: Array<[string, string, string, string]>,
      extra: Partial<typeof t.rxOrders.$inferInsert> = {},
    ) => ({
      id: id("rx_orders", `${p.id}:${daysBack}`),
      patientId: p.id,
      rxOrderId: `RX-${p.id.slice(0, 4).toUpperCase()}${daysBack}`,
      doctorSpecialty: staff[drKey].doctorSpecialty?.[0] ?? null,
      prescribingDr: name(drKey),
      drEmail: staff[drKey].email,
      drId: staff[drKey].id,
      prescribedDate: daysAgo(daysBack),
      validTill: daysFromNow(30 - daysBack),
      city: p.city ?? "Amman",
      prescriptions: items.map(
        ([diagnosis, medication, dosage, frequency]) => ({
          diagnosis,
          medication,
          dosage,
          frequency,
        }),
      ),
      rxStatus: status,
      submitted: status !== "not reviewed",
      ...extra,
    });
    const rxRows = [
      rx(
        byName("Layla"),
        "james",
        "completed",
        6,
        [
          ["Post-op pain", "Paracetamol", "1 g", "Every 6 hours"],
          ["DVT prophylaxis", "Rivaroxaban", "10 mg", "Once daily"],
        ],
        {
          rxDispenserName: "City Pharmacy (demo)",
          rxDispenserContact: "+962 6 000 0000",
        },
      ),
      rx(
        byName("Noor"),
        "omar",
        "partially filled",
        4,
        [
          ["Post-op pain", "Ibuprofen", "400 mg", "Every 8 hours"],
          ["Post-op pain", "Tramadol", "50 mg", "As needed"],
        ],
        {
          rxDispenserName: "Al-Shifa Pharmacy (demo)",
          partialRxNotes: "Tramadol out of stock.",
        },
      ),
      // Three drugs: three item rows; tied to the pre-op visit.
      rx(
        byName("Mahmoud"),
        "omar",
        "not reviewed",
        1,
        [
          ["Tibia fracture", "Paracetamol", "1 g", "Every 6 hours"],
          ["DVT prophylaxis", "Enoxaparin", "40 mg", "Once daily"],
          ["Gastric protection", "Omeprazole", "20 mg", "Once daily"],
        ],
        { encounterId: preOpVisit.id },
      ),
    ];
    await db.insert(t.rxOrders).values(rxRows);
    // One row per prescribed drug, as every prescription write does (lib/rx/items.ts).
    for (const order of rxRows) {
      const items = planRxItems(order);
      if (items.length > 0) await db.insert(t.rxOrderItems).values(items);
    }

    // ── Telegram threads and messages ────────────────────────────────────────
    type Msg = [
      sender: string,
      text: string,
      hoursAgo: number,
      translated?: string,
    ];
    const threads: Record<string, Msg[]> = {
      Mahmoud: [
        [
          "patient",
          "السلام عليكم، رجلي ما زالت منتفخة ولا أستطيع المشي",
          30,
          "Hello, my leg is still swollen and I can't walk",
        ],
        [
          "huda",
          "Thank you Mahmoud. Please send a photo of your leg and your X-ray.",
          29,
        ],
        ["patient", "شكرا، أرسلت الصور", 28, "Thanks, I sent the pictures"],
        [
          "omar",
          "Your surgery is planned for Thursday at Al-Amal Field Hospital. Please don't eat after midnight.",
          5,
        ],
        ["patient", "THANKS", 4],
      ],
      Rania: [
        ["patient", "When is my appointment?", 50],
        [
          "james",
          "Your pre-op check is tomorrow at 9:00. Bring your diabetes medicines.",
          48,
        ],
      ],
      Zahra: [
        ["patient", "درد پایم کمتر شده", 20, "The pain in my leg is less"],
        ["youssef", "Good news. Keep walking short distances every day.", 18],
      ],
      Gul: [
        ["patient", "زما لاس ښه دی، مننه", 12, "My hand is good, thank you"],
      ],
      Yusuf: [
        [
          "patient",
          "Hi, I hurt my knee playing football. Can a doctor see me?",
          3,
        ],
      ],
      Mariam: [
        [
          "patient",
          "ابنتي عمرها ست سنوات وكوعها مكسور منذ شهرين",
          2,
          "My daughter is six and her elbow has been broken for two months",
        ],
      ],
      Daniel: [["patient", "Gracias por la ayuda", 26, "Thanks for the help"]],
    };
    for (const p of patients.filter((x) => x.telegramChatId)) {
      const msgs = threads[p.firstName ?? ""] ?? [];
      const unread =
        msgs.length && msgs[msgs.length - 1][0] === "patient" ? 1 : 0;
      const [thread] = await db
        .insert(t.telegramThreads)
        .values({
          id: id("telegram_threads", p.telegramChatId!),
          chatId: p.telegramChatId!,
          patientId: p.id,
          participants: [],
          unreadCount: unread,
          status: p.status === "Post-Op / Discharged" ? "archived" : "active",
          createdAt: p.createdAt,
          updatedAt: msgs.length
            ? daysAgo(0, msgs[msgs.length - 1][2])
            : p.createdAt,
        })
        .returning();
      // The app writes both the telegram_messages table and the thread's JSON
      // copy (still what the web chart reads), so the seed does the same.
      const copies: NonNullable<
        typeof t.telegramThreads.$inferInsert.messages
      > = [];
      for (const [sender, text, hoursAgo, translated] of msgs) {
        const isPatient = sender === "patient";
        const message = {
          id: id("telegram_messages", `${p.telegramChatId}:${hoursAgo}h`),
          text,
          sender: isPatient ? "patient" : name(sender),
          senderId: isPatient ? p.telegramChatId : staff[sender].id,
          timestamp: daysAgo(0, hoursAgo),
          type: "text" as const,
          translatedText: translated,
          isTranslated: Boolean(translated),
        };
        await db.insert(t.telegramMessages).values({
          ...message,
          threadId: thread.id,
          translatedText: translated ?? null,
          createdAt: message.timestamp,
        });
        copies.push(message);
      }
      if (copies.length) {
        await db
          .update(t.telegramThreads)
          .set({ messages: copies })
          .where(eq(t.telegramThreads.id, thread.id));
      }
    }

    // Intake form link for the Telegram patient who hasn't filled it in yet.
    const newcomer = patients.find((p) => !p.hasSubmittedInfo)!;
    await db.insert(t.telegramIntakeTokens).values({
      id: id("telegram_intake_tokens", "demo-intake-token"),
      token: "demo-intake-token",
      patientId: newcomer.id,
      telegramChatId: newcomer.telegramChatId!,
      expiresAt: daysFromNow(7),
      isValid: true,
    });
    await db.insert(t.patientIntakes).values({
      id: id("patient_intakes", "default"),
      mode: "default",
      intakeMessage:
        "Welcome to the Amman Orthopedic Mission. Please fill in the short form below so our team can review your case.",
      confirmationMessage:
        "Thank you. Our triage team will contact you here on Telegram.",
      updatedBy: staff.amira.id,
    });

    // ── Video calls ──────────────────────────────────────────────────────────
    // Each call gets its video visit, as video-call start and the webhook make them: Rania's
    // finished call (with its transcript tied to the visit), Zahra's missed one (cancelled).
    const callRows = [
      {
        id: id("video_call_sessions", "demo-room-rania"),
        patientId: byName("Rania").id,
        roomName: "demo-room-rania",
        startedById: staff.james.id,
        inviteToken: "demo-call-token-1",
        expiresAt: daysAgo(2),
        startedAt: daysAgo(2, 1),
        patientJoinedAt: daysAgo(2, 1),
        endedAt: daysAgo(2, 0.8),
        durationSeconds: 640,
        status: "completed" as const,
        endedReason: "staff_ended",
        photoConsentAt: daysAgo(2, 1),
        photoConsentById: staff.james.id,
      },
      {
        id: id("video_call_sessions", "demo-room-zahra"),
        patientId: byName("Zahra").id,
        roomName: "demo-room-zahra",
        startedById: staff.youssef.id,
        inviteToken: "demo-call-token-2",
        expiresAt: daysAgo(1),
        startedAt: daysAgo(1, 2),
        status: "missed" as const,
        endedReason: "patient_no_show",
      },
    ];
    await db.insert(t.videoCallSessions).values(callRows);
    // createVisitForCall + syncVisitWithCall in lib/visits/service.ts.
    const callVisitIds = new Map<string, string>();
    for (const call of callRows) {
      const status = encounterStatusForCall(call.status);
      const over = status === "finished" || status === "cancelled";
      const visitId = id("patient_encounters", `call:${call.id}`);
      callVisitIds.set(call.id, visitId);
      await db.insert(t.patientEncounters).values({
        id: visitId,
        patientId: call.patientId,
        class: "VR",
        status,
        startAt: call.startedAt,
        endAt: over ? (call.endedAt ?? null) : null,
        videoCallSessionId: call.id,
        source: "video_call",
        recordedById: call.startedById,
        recordedByName: call.startedById === staff.james.id ? name("james") : name("youssef"),
      });
    }
    const raniaCall = callRows.find((c) => c.roomName === "demo-room-rania")!;
    const raniaEndedAt = raniaCall.endedAt ?? daysAgo(2);
    const transcript = {
      videoCallSessionId: raniaCall.id,
      callStartedAt: raniaCall.startedAt.toISOString(),
      durationSeconds: raniaCall.durationSeconds ?? null,
      mode: "post_call" as const,
      doctorLocale: "en-US",
      patientLocale: "en-US",
      languageSupported: true,
      engine: "demo-seed",
      droppedFrames: 0,
      segments: [
        { speaker: "doctor" as const, text: "Good morning Rania, how is the knee today?", startMs: 4000, endMs: 7000 },
        { speaker: "patient" as const, text: "Better. It still hurts on the stairs.", startMs: 8000, endMs: 11000 },
        { speaker: "doctor" as const, text: "Keep the exercises going. Bring your blood sugar readings tomorrow.", startMs: 12000, endMs: 17000 },
      ],
    };
    const transcriptNoteId = id("notes", `${raniaCall.patientId}:${staff.james.id}:patient_call`);
    await db.insert(t.notes).values({
      id: transcriptNoteId,
      patientId: raniaCall.patientId,
      email: staff.james.email,
      noteType: "patient_call",
      date: raniaEndedAt,
      authorId: staff.james.id,
      authorName: name("james"),
      attendingPhysicianId: staff.james.id,
      attendingPhysicianName: name("james"),
      content: transcript,
      // A machine transcript stays a draft until a clinician reads it.
      draft: true,
      encounterId: callVisitIds.get(raniaCall.id)!,
      createdAt: raniaEndedAt,
      updatedAt: raniaEndedAt,
    });
    await db.insert(t.noteEdits).values({
      id: id("note_edits", `${transcriptNoteId}:created`),
      noteId: transcriptNoteId,
      editorId: staff.james.id,
      editorName: name("james"),
      editorAccountType: staff.james.accountType,
      editorCareTeamRole: "surgeon",
      editType: "created",
      contentSnapshot: transcript,
      createdAt: raniaEndedAt,
    });

    // ── Notifications ────────────────────────────────────────────────────────
    // Notices of the seeded clinic's other staff, each stored as its kind in the notice catalog
    // stores it (packages/shared/src/notifications): row type, link and category. The accounts
    // visitors copy (amira, sara) get none here: each visitor gets one sample of every kind
    // their role gets instead, pointing at their own copies (./sampleNotices.ts).
    const notify = async (
      kind: NoticeKindId,
      message: string,
      userKeys: string[],
      patient?: (typeof patients)[number],
      hoursAgo = 1,
    ) => {
      const entry = noticeKind(kind);
      const [n] = await db
        .insert(t.notifications)
        .values({
          id: id("notifications", message),
          message,
          type: entry.rowType!,
          patientId: patient?.id,
          redirectTo: entry.link ? entry.link(patient ? { patientId: patient.id } : {}) : undefined,
          category: entry.category,
          createdAt: daysAgo(0, hoursAgo),
        })
        .returning();
      await db
        .insert(t.userNotifications)
        .values(
          userKeys.map((k, i) => ({
            id: id("user_notifications", `${n.id}:${staff[k].id}`),
            userId: staff[k].id,
            notificationId: n.id,
            read: i % 2 === 1,
          })),
        );
    };
    await notify(
      "patient.intake_form",
      "New patient registration: Yusuf Saad via Telegram",
      ["huda", "karim"],
      byName("Yusuf"),
      3,
    );
    await notify(
      "patient.intake_form",
      "New patient registration: Mariam Haddad via Telegram",
      ["huda", "karim"],
      byName("Mariam"),
      2,
    );
    await notify(
      "patient.specialty_no_doctors",
      `Patient Fatima Noori has been assigned the specialty "${S.ONCOLOGY}" which currently has no clinicians available in the system.`,
      ["huda", "omar"],
      byName("Fatima"),
      20,
    );
    await notify(
      "patient.specialty_case",
      `New ${S.TRAUMA} case. Patient Mahmoud Qasem.`,
      ["omar"],
      byName("Mahmoud"),
      26,
    );
    await notify(
      "admin.new_signup",
      `New Clinician signup: Nadia Fares (nadia@${DEMO_DOMAIN})`,
      ["omar"],
      undefined,
      6,
    );

    await db.insert(t.adminNotifications).values({
      id: id("admin_notifications", "day-3-lists"),
      senderId: staff.amira.id,
      message: "Surgery lists for day 3 are final",
      type: "announcement",
      description:
        "Please check your patients' pre-op status on the dashboard before 18:00.",
      createdAt: daysAgo(0, 8),
    });

    // ── Admin queues ─────────────────────────────────────────────────────────
    await db.insert(t.userProfileUpdateRequests).values({
      id: id("user_profile_update_requests", "sara:doctorSpecialty"),
      userId: staff.sara.id,
      fieldName: "doctorSpecialty",
      currentValue: staff.sara.doctorSpecialty,
      requestedValue: [S.FOOT_AND_ANKLE, S.SPORTS_ARTHROSCOPY],
      status: "pending",
      userEmail: staff.sara.email,
      userName: name("sara"),
    });
    await db.insert(t.userFeedback).values([
      {
        id: id("user_feedback", "huda:hospital-filter"),
        userId: staff.huda.id,
        category: "feature_request",
        title: "Filter dashboard by hospital",
        description:
          "During the mission we split patients between two hospitals. A hospital filter would help triage.",
        platform: "mobile",
        mobilePlatform: "ios",
        status: "open",
        appVersion: "1.0.130",
      },
      {
        id: id("user_feedback", "omar:offline-notes"),
        userId: staff.omar.id,
        category: "offline_access",
        title: "Notes saved offline showed up after reconnecting",
        description:
          "Worked as expected in the theatre with no signal. Thanks!",
        platform: "mobile",
        mobilePlatform: "ios",
        status: "resolved",
        reviewedBy: staff.amira.id,
        reviewedAt: daysAgo(1),
      },
    ]);

    // ── Staff Telegram bot ───────────────────────────────────────────────────
    // A made-up bot, a few connected staff and recent deliveries, so the admin
    // section and profile card have something to show. No bot actually runs:
    // with no telegram-bots container, the section shows "Not running" after
    // two minutes and nothing is sent.
    const DEMO_BOT_ID = 7000000001;
    await db.insert(t.staffBotSettings).values({
      id: 1,
      enabled: true,
      mode: "bot_only",
      detailLevel: "minimal",
      quietHoursBehavior: "drop",
      orgDisplayName: "Demo Clinic",
      botId: DEMO_BOT_ID,
      botUsername: "demo_staff_bot",
      botTokenHint: "70…Qk",
      botHeartbeatAt: new Date(),
      updatedBy: staff.amira.id,
    });
    const tgLinks: Array<[string, number, string, string, "active" | "paused" | "blocked"]> = [
      ["amira", 9100001, "amira_h", "Amira", "active"],
      ["omar", 9100002, "omar.k", "Omar", "active"],
      ["sara", 9100003, "sara_n", "Sara", "paused"],
      ["huda", 9100004, "huda_t", "Huda", "blocked"],
    ];
    await db.insert(t.staffBotLinks).values(
      tgLinks.map(([key, tgId, username, first, status]) => ({
        id: id("staff_bot_links", key),
        userId: staff[key].id,
        telegramUserId: tgId,
        chatId: tgId,
        telegramUsername: username,
        telegramFirstName: first,
        botId: DEMO_BOT_ID,
        status,
        confirmedAt: daysAgo(14),
        lastDeliveryAt: status === "blocked" ? daysAgo(3) : daysAgo(0, 2),
        lastError: status === "blocked" ? "Forbidden: bot was blocked by the user" : null,
        lastErrorAt: status === "blocked" ? daysAgo(2) : null,
      })),
    );
    const delivery = (
      key: string,
      kind: string,
      hoursAgo: number,
      status: "sent" | "dropped" | "failed",
      extra: { dropReason?: string; lastError?: string; attempts?: number } = {},
    ) => ({
      id: id("notification_deliveries", `${key}:${kind}:${hoursAgo}h`),
      userId: staff[key].id,
      kind,
      status,
      attempts: extra.attempts ?? (status === "dropped" ? 0 : 1),
      dropReason: extra.dropReason ?? null,
      lastError: extra.lastError ?? null,
      chatId: tgLinks.find(([k]) => k === key)?.[1] ?? null,
      createdAt: daysAgo(0, hoursAgo),
      sentAt: status === "sent" ? daysAgo(0, hoursAgo) : null,
      expiresAt: daysAgo(0, hoursAgo - 24),
      priority: kind === "admin_notification" ? 2 : 1,
    });
    await db.insert(t.notificationDeliveries).values([
      delivery("amira", "admin_notification", 8, "sent"),
      delivery("omar", "admin_notification", 8, "sent"),
      delivery("sara", "admin_notification", 8, "dropped", { dropReason: "paused" }),
      delivery("omar", "patient_update", 5, "sent"),
      delivery("amira", "patient_message", 3, "sent", { attempts: 2 }),
      delivery("omar", "patient_message", 3, "dropped", { dropReason: "quiet_hours" }),
      delivery("huda", "internal_message", 50, "failed", {
        lastError: "Forbidden: bot was blocked by the user",
      }),
      delivery("amira", "internal_message", 2, "sent"),
    ]);

    return {
      staff: staffSeed.map((s) => ({
        key: s.key,
        email: `${s.key}@${DEMO_DOMAIN}`,
        accountType: s.accountType,
        admin: Boolean(s.admin),
        authorized: s.authorized,
      })),
      patients: patients.length,
      missionName: mission.name,
      intakePath: "/telegram-patient/demo-intake-token",
    };
  }
}
