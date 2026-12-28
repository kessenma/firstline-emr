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
// Round 2 (docs/features/my-cases/next.md), in both shapes: every account of the set (a
// pending one too) is a member (`team_members`); the mission's day runs 07:30 to 16:30; cleared patients carry
// the operation and minutes planned at clearing; one room has a published team on one day
// (before arrival: the first day's Room 1, the people of its first case; on the ground: today's
// Room 1); and three more made-up patients have a finished, signed case each with start and end
// times (the same operation by the same surgeon), so learned durations show.
//
// Everything is made by an account of the set (the mission, its patients, its cases), which is
// how `firstline test-accounts remove` takes it all away again (removalPlan.ts: missions,
// patients and cases made by the set's accounts; the mission's settings, roles, publications,
// members and room teams go with the mission). Patients carry the set's made-up family name,
// "Testpatient (<label>)".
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
  caseRoomTeams,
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
  status: "Pre-Op / Cleared" | "Pre-Op / Not Cleared" | "Post-Op / Discharged";
  createdAt: Date;
  specialties: string[];
  /** What was planned when the patient was cleared (round 2, Q41); cleared patients only. */
  plannedOperation: string | null;
  plannedMinutes: number | null;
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

/** A case done before, with its times (round 2, Q38), so learned durations have something to show. */
export interface ShapeFinishedCase {
  id: string;
  patientKey: number;
  day: string;
  room: string;
  operation: string;
  startedAt: Date;
  endedAt: Date;
  surgeon: ShapeAccount;
}

/** One room's published team on one day (round 2, Q37). */
export interface ShapeRoomTeam {
  day: string;
  room: string;
  slots: Array<{ role: "surgeon" | "anesthesia" | "assistant"; account?: ShapeAccount; name?: string }>;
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
  /** The day's start and end in mission time (round 2, Q33). */
  dayStart: string;
  dayEnd: string;
  creator: ShapeAccount;
  planner: ShapeAccount | null;
  /** Every account of the set, pending ones too: `team_members` rows (round 2, Q24). */
  members: ShapeAccount[];
  patients: ShapePatient[];
  cases: ShapeCase[];
  finished: ShapeFinishedCase[];
  roomTeam: ShapeRoomTeam | null;
  /** Import rows; `mrnOf` fills record numbers once the patients exist. */
  importRows: (mrnOf: (key: number) => string | null) => ImportRow[];
}

export const SHAPE_TIME_ZONE = "UTC";
/** Not the defaults (08:00 to 16:00), so a Day view shows the mission's own setting. */
export const SHAPE_DAY_START = "07:30";
export const SHAPE_DAY_END = "16:30";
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
  const cleared = status === "Pre-Op / Cleared";
  return {
    key: i,
    firstName: FIRST_NAMES[i % FIRST_NAMES.length]!,
    lastName: `${TEST_PATIENT_LAST_NAME} (${label})`,
    // Made-up dates of birth, one per patient, so name and date of birth name exactly one.
    dob: `${1950 + 3 * i}-${String((i % 12) + 1).padStart(2, "0")}-${String(10 + (i % 18)).padStart(2, "0")}`,
    status,
    createdAt,
    specialties,
    plannedOperation: cleared ? OPERATIONS[i % OPERATIONS.length]! : null,
    plannedMinutes: cleared ? MINUTES[i % MINUTES.length]! : null,
  };
}

/** Durations of the three finished cases: one operation by one surgeon, so its median shows. */
const FINISHED_MINUTES = [55, 65, 60];

/**
 * Three made-up patients whose operations are done (keys after the others), each with a signed
 * case that has a start and an end time, all the same operation by the same surgeon (three is
 * what the operation-and-surgeon median needs).
 */
function finishedOf(
  first: number,
  days: readonly string[],
  label: string,
  surgeon: ShapeAccount,
  specialtyFor: (i: number) => string[],
  newId: () => string,
): { patients: ShapePatient[]; finished: ShapeFinishedCase[] } {
  const patients: ShapePatient[] = [];
  const finished: ShapeFinishedCase[] = [];
  FINISHED_MINUTES.forEach((minutes, k) => {
    const key = first + k;
    const day = days[k]!;
    const startedAt = atUtc(day, 9 + 2 * k);
    patients.push(patientOf(key, label, "Post-Op / Discharged", atUtc(day, 7), specialtyFor(key)));
    finished.push({ id: newId(), patientKey: key, day, room: ROOMS[1]!, operation: OPERATIONS[0]!, startedAt, endedAt: new Date(startedAt.getTime() + minutes * 60_000), surgeon });
  });
  return { patients, finished };
}

/** A room's team: surgeon, an assistant when there is one, and the typed anesthetist. */
function teamOf(day: string, surgeon: ShapeAccount | null, assistant: ShapeAccount | null): ShapeRoomTeam | null {
  if (!surgeon) return null;
  const slots: ShapeRoomTeam["slots"] = [{ role: "surgeon", account: surgeon }, { role: "anesthesia", name: SHAPE_ANESTHETIST }];
  if (assistant) slots.push({ role: "assistant", account: assistant });
  return { day, room: ROOMS[0]!, slots };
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
  const common = { missionId, name, rooms: ROOMS, dayStart: SHAPE_DAY_START, dayEnd: SHAPE_DAY_END, creator, members: [...accounts] };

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
    // Done on the first two days of the mission.
    const done = finishedOf(made.length, [days[0]!, days[1]!, days[1]!], label, clinicians[0] ?? creator, specialtyFor, newId);
    return {
      ...common,
      shape,
      status: "active",
      startDay,
      endDay: days[4]!,
      days,
      planner: null,
      patients: [...made, ...done.patients],
      cases: [],
      finished: done.finished,
      // Today's Room 1 team: a case put there today (by hand or by import) takes it.
      roomTeam: teamOf(today, clinicians[0] ?? null, clinicians[1] ?? null),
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
  // Done three, two and one day ago, before this trip starts: history for the learned minutes.
  const done = finishedOf(made.length, [addDays(today, -3), addDays(today, -2), addDays(today, -1)], label, clinicians[0] ?? creator, specialtyFor, newId);
  // The first day's Room 1 team is the people of its first case, so the published list and the
  // team agree; a case put in that room that day (an import, a publish) takes the team.
  const firstCase = cases[0];
  const firstAssistant = firstCase?.people.find((p) => p.role === "assistant")?.account ?? null;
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
    ...common,
    shape,
    status: "planned",
    startDay,
    endDay: days[4]!,
    days,
    planner,
    patients: [...made, ...done.patients],
    cases,
    finished: done.finished,
    roomTeam: teamOf(days[0]!, surgeonOf(0), firstAssistant),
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
    dayStart: plan.dayStart,
    dayEnd: plan.dayEnd,
    updatedById: by.id,
    createdAt: earlier,
    updatedAt: earlier,
  });
  if (plan.planner) {
    await tx.insert(missionRoles).values({ missionId: plan.missionId, scopeKey: plan.missionId, userId: plan.planner.id, role: "planner", addedById: by.id, createdAt: earlier });
  }
  // Every account of the set (pending ones too) is a member of the mission (team_members; a trigger keeps
  // users.missions as their copy): calls for a place reach the set's clinicians, and the
  // mission's case rows sync to each member's phone.
  for (const m of plan.members) {
    await tx.insert(teamMembers).values({
      kind: "mission",
      missionId: plan.missionId,
      userId: m.id,
      how: "test_accounts",
      addedById: by.id,
      addedByName: byName,
      joinedAt: earlier,
      createdAt: earlier,
      updatedAt: earlier,
    });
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
        plannedOperation: p.plannedOperation,
        plannedMinutes: p.plannedMinutes,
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

  // Finished cases, signed, with their start and end times (the durations route reads them).
  for (const f of plan.finished) {
    const patientId = ids.get(f.patientKey)!.id;
    const surgeonName = personName(f.surgeon);
    await tx.insert(surgicalCases).values({
      id: f.id,
      patientId,
      missionId: plan.missionId,
      operation: f.operation,
      status: "signed",
      createdAt: f.startedAt,
      createdById: f.surgeon.id,
      createdByName: surgeonName,
      deviceId: "web",
      receivedAt: f.startedAt,
      updatedAt: f.endedAt,
      plannedOn: f.day,
      room: f.room,
      listPosition: 1,
      confirmedAt: f.startedAt,
      confirmedById: f.surgeon.id,
      confirmedByName: surgeonName,
      startedAt: f.startedAt,
      endedAt: f.endedAt,
      signedAt: f.endedAt,
      signedById: f.surgeon.id,
      signedByName: surgeonName,
      planChangedAt: f.startedAt,
      planChangedByName: surgeonName,
    });
    await tx.insert(caseAssignments).values({
      caseId: f.id,
      patientId,
      missionId: plan.missionId,
      scopeKey: plan.missionId,
      userId: f.surgeon.id,
      name: surgeonName,
      role: "surgeon",
      state: "on",
      via: "self",
      addedById: f.surgeon.id,
      addedByName: surgeonName,
      publishedAt: f.startedAt,
      createdAt: f.startedAt,
      updatedAt: f.startedAt,
    });
  }

  // One room's published team for one day (a case put in that room that day takes it).
  if (plan.roomTeam) {
    const publisher = plan.planner ?? by;
    for (const s of plan.roomTeam.slots) {
      await tx.insert(caseRoomTeams).values({
        missionId: plan.missionId,
        scopeKey: plan.missionId,
        day: plan.roomTeam.day,
        room: plan.roomTeam.room,
        role: s.role,
        userId: s.account?.id ?? null,
        name: s.account ? personName(s.account) : s.name!,
        publishedAt: earlier,
        publishedById: publisher.id,
        publishedByName: personName(publisher),
        createdAt: earlier,
        updatedAt: earlier,
      });
    }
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
    members: plan.members.length,
    dayStart: plan.dayStart,
    dayEnd: plan.dayEnd,
    finishedCases: plan.finished.length,
    roomTeam: plan.roomTeam
      ? { day: plan.roomTeam.day, room: plan.roomTeam.room, people: plan.roomTeam.slots.map((s) => (s.account ? personName(s.account) : s.name!)) }
      : null,
    clearingPlans: plan.patients.filter((p) => p.plannedOperation).length,
  };
}
