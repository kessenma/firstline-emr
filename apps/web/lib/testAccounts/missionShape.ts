// apps/web/lib/testAccounts/missionShape.ts
//
// A made-up My cases mission for a set of test accounts (`firstline test-accounts create
// --mission-shape before-arrival|on-ground`), in the two ways a mission's list is built (D17 of
// docs/features/my-cases/README.md):
//
//   before_arrival  Starts in a week and runs five days; Planner assigns; a clinician of the set
//                   marked planner. Twelve made-up cleared patients: eight with cases planned
//                   across the five days (published, none confirmed yet), four still waiting.
//                   Also the rows of a spreadsheet for `firstline cases import`: the four waiting
//                   patients (two by record number, two by name and date of birth), one row that
//                   matches nobody and one that clashes with a case already planned.
//   on_ground       Started two days ago and runs five days; Pick your own; no planner. Two
//                   made-up patients arrived on each day so far: those of earlier days cleared and
//                   waiting for a case, today's not cleared yet. Nothing is planned.
//
// Everything is made by an account of the set (the mission, its patients, its cases), which is
// how `firstline test-accounts remove` takes it all away again (removalPlan.ts: missions,
// patients and cases made by the set's accounts; the mission's settings, roles and publications
// go with the mission). Patients carry the set's made-up family name, "Testpatient (<label>)".
//
// planMissionShape is pure (tests fix the clock and the ids); writeMissionShape writes the plan
// inside the create transaction.
//
// Usage (a server with ALLOW_TEST_ACCOUNTS_ON set to its own address; a key with api-clients,
// and export and import for the cases commands):
//
//   firstline test-accounts create --set sync-rig --label mc-before \
//     --mission-shape before-arrival --cases-csv mc-before.csv --out mc-before.json
//   firstline test-accounts create --set sync-rig --label mc-ground \
//     --mission-shape on-ground --out mc-ground.json
//
// Both print the mission's id and the `firstline cases list` / `cases import` lines to run next.
// Remove with `firstline test-accounts remove --label mc-before` (and mc-ground).

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { addDays, type ImportRow } from "@firstline/shared/my-cases";
import { TEST_PATIENT_LAST_NAME, type TestMissionShape, type TestMissionView } from "@firstline/shared/test-accounts";
import {
  caseAssignments,
  caseListPublications,
  missionCaseSettings,
  missionRoles,
  missions,
  patients,
  surgicalCases,
  teamMembers,
  users,
} from "@/db/schema";
import { assignPatientSpecialties } from "@/lib/specialties/assign";
import type { TestAccountsDb } from "./create";

/** The accounts of the set, as the plan needs them. */
export interface ShapeAccount {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  kind: "clinician" | "triage";
  admin: boolean;
  state: "approved" | "pending";
  /** Specialties the account holds. */
  held: string[];
}

export interface ShapePatient {
  key: number;
  firstName: string;
  lastName: string;
  dob: string;
  status: "Pre-Op / Cleared" | "Pre-Op / Not Cleared";
  createdAt: Date;
  specialties: string[];
}

export interface ShapeCase {
  id: string;
  patientKey: number;
  day: string;
  room: string;
  position: number;
  minutes: number;
  operation: string;
  people: Array<{ role: "surgeon" | "assistant" | "anesthesia_provider"; account?: ShapeAccount; name?: string }>;
}

export interface MissionShapePlan {
  shape: TestMissionShape;
  missionId: string;
  name: string;
  status: "planned" | "active";
  startDay: string;
  endDay: string;
  days: string[];
  rooms: string[];
  creator: ShapeAccount;
  planner: ShapeAccount | null;
  members: ShapeAccount[];
  patients: ShapePatient[];
  cases: ShapeCase[];
  /** Import rows; `mrnOf` fills record numbers once the patients exist. */
  importRows: (mrnOf: (key: number) => string | null) => ImportRow[];
}

export const SHAPE_TIME_ZONE = "UTC";
const ROOMS = ["Room 1", "Room 2"];
const FIRST_NAMES = ["Amal", "Bilal", "Carmen", "Dina", "Emil", "Fadi", "Gita", "Hana", "Idris", "Jana", "Karim", "Lena"];
const OPERATIONS = [
  "Inguinal hernia repair",
  "Cleft lip repair",
  "Cataract extraction, left",
  "Clubfoot release",
  "Burn contracture release, hand",
  "Thyroidectomy",
  "Hydrocele repair",
  "Knee arthroscopy, right",
  "Tendon transfer, hand",
  "Excision of lipoma, back",
  "Hip arthroplasty, right",
  "Tonsillectomy",
];
const MINUTES = [60, 90, 45, 120, 75, 150, 45, 60];
/** Day of the mission (0-4) of each planned case before arrival: two, two, two, one, one. */
const PLANNED_DAYS = [0, 0, 1, 1, 2, 2, 3, 4];
/** A typed name for the anesthesia place: local staff with no account (D13). */
export const SHAPE_ANESTHETIST = "Test Anesthetist";

const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const atUtc = (day: string, hour: number) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);

function patientOf(i: number, label: string, status: ShapePatient["status"], createdAt: Date, specialties: string[]): ShapePatient {
  return {
    key: i,
    firstName: FIRST_NAMES[i % FIRST_NAMES.length]!,
    lastName: `${TEST_PATIENT_LAST_NAME} (${label})`,
    // Made-up dates of birth, one per patient, so name and date of birth name exactly one.
    dob: `${1950 + 3 * i}-${String((i % 12) + 1).padStart(2, "0")}-${String(10 + (i % 18)).padStart(2, "0")}`,
    status,
    createdAt,
    specialties,
  };
}

export function planMissionShape(
  shape: TestMissionShape,
  label: string,
  accounts: readonly ShapeAccount[],
  now: Date,
  newId: () => string = randomUUID,
): MissionShapePlan {
  const approved = accounts.filter((a) => a.state === "approved");
  const creator = approved.find((a) => a.admin) ?? approved[0];
  if (!creator) throw new Error("A mission needs an approved account in the set.");
  const clinicians = approved.filter((a) => a.kind === "clinician");
  const held = [...new Set(clinicians.flatMap((c) => c.held))];
  const specialtyFor = (i: number) => (held.length ? [held[i % held.length]!] : []);
  const today = dayOf(now);
  const missionId = newId();
  const name = `Test mission (${label})`;
  const earlier = new Date(now.getTime() - 3_600_000);

  if (shape === "on_ground") {
    const startDay = addDays(today, -2);
    const days = [0, 1, 2, 3, 4].map((n) => addDays(startDay, n));
    const arrived = days.filter((d) => d <= today);
    const made: ShapePatient[] = [];
    arrived.forEach((day, d) => {
      for (const k of [0, 1]) {
        const i = d * 2 + k;
        const createdAt = day === today ? new Date(Math.min(atUtc(day, 8 + k).getTime(), now.getTime())) : atUtc(day, 8 + k);
        made.push(patientOf(i, label, day === today ? "Pre-Op / Not Cleared" : "Pre-Op / Cleared", createdAt, specialtyFor(i)));
      }
    });
    return {
      shape,
      missionId,
      name,
      status: "active",
      startDay,
      endDay: days[4]!,
      days,
      rooms: ROOMS,
      creator,
      planner: null,
      members: clinicians,
      patients: made,
      cases: [],
      importRows: () => [],
    };
  }

  const startDay = addDays(today, 7);
  const days = [0, 1, 2, 3, 4].map((n) => addDays(startDay, n));
  const made = Array.from({ length: 12 }, (_, i) => patientOf(i, label, "Pre-Op / Cleared", earlier, specialtyFor(i)));
  const planner = clinicians.find((c) => !c.admin) ?? clinicians[0] ?? null;
  const positions = new Map<string, number>();
  const surgeonOf = (i: number) => (clinicians.length ? clinicians[i % clinicians.length]! : null);
  const cases: ShapeCase[] = PLANNED_DAYS.map((d, i) => {
    const day = days[d]!;
    const room = ROOMS[i % ROOMS.length]!;
    const position = (positions.get(`${day}|${room}`) ?? 0) + 1;
    positions.set(`${day}|${room}`, position);
    const people: ShapeCase["people"] = [];
    const surgeon = surgeonOf(i);
    if (surgeon) people.push({ role: "surgeon", account: surgeon });
    // An assistant on every third case: a clinician who operates nowhere else that day, so the
    // made-up list holds no double booking of its own (the list would warn about one).
    if (i % 3 === 0) {
      const busy = new Set(PLANNED_DAYS.flatMap((dd, j) => (dd === d ? [surgeonOf(j)?.id] : [])));
      const free = clinicians.find((c) => !busy.has(c.id));
      if (free) people.push({ role: "assistant", account: free });
    }
    if (i % 2 === 0) people.push({ role: "anesthesia_provider", name: SHAPE_ANESTHETIST });
    return { id: newId(), patientKey: i, day, room, position, minutes: MINUTES[i % MINUTES.length]!, operation: OPERATIONS[i]!, people };
  });
  const nextPlace = (day: string, room: string) => (positions.get(`${day}|${room}`) ?? 0) + 1;
  const surgeonEmail = clinicians[0]?.email ?? null;
  const importRows = (mrnOf: (key: number) => string | null): ImportRow[] => [
    { mrn: mrnOf(8), plannedOn: days[0]!, operation: OPERATIONS[8]!, room: ROOMS[0], listPosition: nextPlace(days[0]!, ROOMS[0]!), plannedMinutes: 60, surgeonEmail },
    { mrn: mrnOf(9), plannedOn: days[2]!, operation: OPERATIONS[9]!, room: ROOMS[1], listPosition: nextPlace(days[2]!, ROOMS[1]!), plannedMinutes: 30 },
    { firstName: made[10]!.firstName, lastName: made[10]!.lastName, dob: made[10]!.dob, plannedOn: days[3]!, operation: OPERATIONS[10]!, room: ROOMS[0], plannedMinutes: 120, anesthesiaName: SHAPE_ANESTHETIST },
    { firstName: made[11]!.firstName, lastName: made[11]!.lastName, dob: made[11]!.dob, plannedOn: days[4]!, operation: OPERATIONS[11]!, room: ROOMS[1], standby: true },
    // Matches nobody: listed as unmatched, nothing is made for it.
    { firstName: "Nobody", lastName: `${TEST_PATIENT_LAST_NAME} (${label})`, dob: "1900-01-01", plannedOn: days[1]!, operation: "Made-up row with no patient" },
    // The first planned patient again on its own day: a clash, which the dry run lists.
    { mrn: mrnOf(0), plannedOn: days[0]!, operation: "Second look", room: ROOMS[0], listPosition: 1 },
  ];
  return {
    shape,
    missionId,
    name,
    status: "planned",
    startDay,
    endDay: days[4]!,
    days,
    rooms: ROOMS,
    creator,
    planner,
    members: clinicians,
    patients: made,
    cases,
    importRows,
  };
}

const personName = (a: ShapeAccount) => `${a.firstName} ${a.lastName}`.trim();

/** The transaction createTestAccounts runs in. */
type Tx = Parameters<Parameters<TestAccountsDb["transaction"]>[0]>[0];

/** Writes the plan. Returns the answer's view of the mission. */
export async function writeMissionShape(tx: Tx, plan: MissionShapePlan, now: Date): Promise<TestMissionView> {
  const by = plan.creator;
  const byName = personName(by);
  const earlier = new Date(now.getTime() - 3_600_000);
  await tx.insert(missions).values({
    id: plan.missionId,
    name: plan.name,
    country: "Made-up",
    description: "A made-up mission of a set of test accounts; it goes when the set is removed.",
    status: plan.status,
    startDate: new Date(`${plan.startDay}T00:00:00Z`),
    endDate: new Date(`${plan.endDay}T00:00:00Z`),
    createdBy: by.id,
    createdAt: earlier,
    updatedAt: earlier,
  });
  const before = plan.shape === "before_arrival";
  await tx.insert(missionCaseSettings).values({
    missionId: plan.missionId,
    scopeKey: plan.missionId,
    style: before ? "planner_assigns" : "pick_own",
    itinerary: plan.shape,
    dayArrangedBy: "on_case",
    anesthesiaSource: "visiting",
    timeZone: SHAPE_TIME_ZONE,
    rooms: plan.rooms,
    reminderTime: "17:00",
    reminderPush: true,
    updatedById: by.id,
    createdAt: earlier,
    updatedAt: earlier,
  });
  if (plan.planner) {
    await tx.insert(missionRoles).values({ missionId: plan.missionId, scopeKey: plan.missionId, userId: plan.planner.id, role: "planner", addedById: by.id, createdAt: earlier });
  }
  // Members of the mission (team_members; a trigger keeps users.missions as their copy), so
  // calls for a place reach the set's clinicians.
  for (const m of plan.members) {
    await tx.insert(teamMembers).values({ kind: "mission", missionId: plan.missionId, userId: m.id, how: "test_accounts", addedById: by.id });
  }

  const ids = new Map<number, { id: string; mrn: string | null }>();
  for (const p of plan.patients) {
    const [row] = await tx
      .insert(patients)
      .values({
        firstName: p.firstName,
        lastName: p.lastName,
        dob: new Date(`${p.dob}T00:00:00Z`),
        language: "English",
        chiefComplaint: `Made-up patient: ${plan.name}`,
        status: p.status,
        priority: "Routine",
        hasSubmittedInfo: true,
        isPatient: true,
        careTeam: [],
        missionId: plan.missionId,
        createdById: by.id,
        createdAt: p.createdAt,
        updatedAt: p.createdAt,
      })
      .returning({ id: patients.id, mrn: patients.mrn });
    ids.set(p.key, { id: row.id, mrn: row.mrn == null ? null : String(row.mrn) });
    if (p.specialties.length) await assignPatientSpecialties(tx, row.id, p.specialties, now);
  }

  for (const c of plan.cases) {
    const patientId = ids.get(c.patientKey)!.id;
    await tx.insert(surgicalCases).values({
      id: c.id,
      patientId,
      missionId: plan.missionId,
      operation: c.operation,
      status: "planned",
      createdAt: earlier,
      createdById: (plan.planner ?? by).id,
      createdByName: personName(plan.planner ?? by),
      deviceId: "web",
      receivedAt: earlier,
      updatedAt: earlier,
      plannedOn: c.day,
      room: c.room,
      listPosition: c.position,
      plannedMinutes: c.minutes,
      planChangedAt: earlier,
      planChangedByName: personName(plan.planner ?? by),
    });
    for (const who of c.people) {
      await tx.insert(caseAssignments).values({
        caseId: c.id,
        patientId,
        missionId: plan.missionId,
        scopeKey: plan.missionId,
        userId: who.account?.id ?? null,
        name: who.account ? personName(who.account) : who.name!,
        role: who.role,
        state: "on",
        via: "planner",
        addedById: (plan.planner ?? by).id,
        addedByName: personName(plan.planner ?? by),
        publishedAt: earlier,
        createdAt: earlier,
        updatedAt: earlier,
      });
    }
  }
  for (const day of [...new Set(plan.cases.map((c) => c.day))]) {
    const ofDay = plan.cases.filter((c) => c.day === day);
    const told = [...new Set(ofDay.flatMap((c) => c.people.flatMap((w) => (w.account ? [personName(w.account)] : []))))].sort();
    await tx.insert(caseListPublications).values({
      missionId: plan.missionId,
      scopeKey: plan.missionId,
      day,
      publishedById: (plan.planner ?? by).id,
      publishedByName: personName(plan.planner ?? by),
      publishedAt: earlier,
      summary: { newCases: ofDay.length, moved: 0, cancelled: 0, putOn: ofDay.reduce((n, c) => n + c.people.length, 0), takenOff: 0, told },
    });
  }

  const planned = new Set(plan.cases.map((c) => c.patientKey));
  return {
    id: plan.missionId,
    name: plan.name,
    shape: plan.shape,
    startDate: plan.startDay,
    endDate: plan.endDay,
    timeZone: SHAPE_TIME_ZONE,
    plannedCases: plan.cases.length,
    patients: plan.patients.length,
    waiting: plan.patients.filter((p) => p.status === "Pre-Op / Cleared" && !planned.has(p.key)).length,
    importRows: plan.importRows((key) => ids.get(key)?.mrn ?? null),
  };
}
