// apps/web/lib/demo/myCasesSample.ts
//
// The My cases part of the made-up clinic (docs/features/my-cases/contract.md, Backup, export,
// delete, demo): the two seeded missions get a case list.
//
//   Amman Orthopedic Mission: on the ground, Pick your own with a planner marked (the seeded
//   doctor, so a visitor entering as the doctor plans), an anesthesia lead (the seeded anesthesia
//   clinician) and a surgical lead (a label only).
//   Today's list is published; tomorrow is in draft (two new cases, not yet published). One
//   cleared patient still needs a surgeon.
//   Irbid Follow-up Clinic: before the team arrives, Planner assigns, a planner marked (the
//   nurse), five planned days of cases from its start date, published, none confirmed yet.
//
// The seeded admin plans as an admin (D5) and needs no marker. Every id comes from seedId, so a
// reset writes the same rows; days are relative to today in the missions' time zone. Everyone
// put on a case here already holds that chart (lead, specialty or admin), so the seed needs no
// care-team rows of its own (D8 adds them when someone is put on through the routes).
import {
  addDays,
  emptyDraft,
  todayIn,
  type AssignmentRole,
  type DraftData,
  type DraftStamp,
  type PublicationSummary,
} from "@firstline/shared/my-cases";
import type * as t from "@/db/schema";

export const MY_CASES_SAMPLE_TIME_ZONE = "Asia/Amman";

type Person = { id: string; name: string };
type PatientRef = { id: string };

export interface MyCasesSampleInput {
  id: (table: string, key: string) => string;
  now: Date;
  missions: { amman: { id: string }; irbid: { id: string; startDate: Date } };
  staff: Record<"amira" | "sara" | "omar" | "james" | "youssef" | "lina" | "huda" | "rana", Person>;
  patients: Record<"rania" | "daniel" | "mahmoud" | "hassan" | "yusuf" | "mariam" | "fatima" | "omid" | "ahmad", PatientRef>;
}

export interface MyCasesSample {
  settings: Array<typeof t.missionCaseSettings.$inferInsert>;
  roles: Array<typeof t.missionRoles.$inferInsert>;
  localStaff: Array<typeof t.missionLocalStaff.$inferInsert>;
  cases: Array<typeof t.surgicalCases.$inferInsert>;
  assignments: Array<typeof t.caseAssignments.$inferInsert>;
  drafts: Array<typeof t.caseListDrafts.$inferInsert>;
  publications: Array<typeof t.caseListPublications.$inferInsert>;
  roomTeams: Array<typeof t.caseRoomTeams.$inferInsert>;
  clearingPlans: Array<{ patientId: string; plannedOperation: string; plannedMinutes: number }>;
}

interface CasePlan {
  key: string;
  patient: PatientRef;
  operation: string;
  day: string;
  room: string;
  position: number;
  minutes: number;
  people: Array<{ role: AssignmentRole; person?: Person; name?: string; localStaffKey?: string }>;
}

export function myCasesSample(input: MyCasesSampleInput): MyCasesSample {
  const { id, now, missions, staff, patients } = input;
  const tz = MY_CASES_SAMPLE_TIME_ZONE;
  const today = todayIn(tz, now);
  const tomorrow = addDays(today, 1);
  const irbidStart = todayIn(tz, missions.irbid.startDate);
  const earlier = new Date(now.getTime() - 26 * 3_600_000);

  const settings: MyCasesSample["settings"] = [
    {
      id: id("mission_case_settings", "amman"),
      missionId: missions.amman.id,
      scopeKey: missions.amman.id,
      style: "pick_own",
      itinerary: "on_ground",
      dayArrangedBy: "on_case",
      anesthesiaSource: "visiting",
      timeZone: tz,
      rooms: ["OR 1", "OR 2"],
      reminderTime: "17:00",
      reminderPush: true,
      dayStart: "08:00",
      dayEnd: "16:00",
      specialtyMinutes: { "Orthopedic Trauma": 90, "Pediatric Orthopedics": 45 },
      updatedById: staff.amira.id,
      updatedAt: earlier,
      createdAt: earlier,
    },
    {
      id: id("mission_case_settings", "irbid"),
      missionId: missions.irbid.id,
      scopeKey: missions.irbid.id,
      style: "planner_assigns",
      itinerary: "before_arrival",
      dayArrangedBy: "on_case",
      anesthesiaSource: "local_staff",
      timeZone: tz,
      rooms: ["Clinic room"],
      reminderTime: "18:00",
      reminderPush: true,
      updatedById: staff.amira.id,
      updatedAt: earlier,
      createdAt: earlier,
    },
  ];
  const roles: MyCasesSample["roles"] = [
    { id: id("mission_roles", "amman:sara:planner"), missionId: missions.amman.id, scopeKey: missions.amman.id, userId: staff.sara.id, role: "planner", addedById: staff.amira.id, createdAt: earlier },
    { id: id("mission_roles", "irbid:huda:planner"), missionId: missions.irbid.id, scopeKey: missions.irbid.id, userId: staff.huda.id, role: "planner", addedById: staff.amira.id, createdAt: earlier },
    // Amman's surgical lead: the surgeon who leads the sample patient's care team, a member of
    // the mission. A label after the name wherever the mission's people are listed.
    { id: id("mission_roles", "amman:omar:surgical_lead"), missionId: missions.amman.id, scopeKey: missions.amman.id, userId: staff.omar.id, role: "surgical_lead", addedById: staff.amira.id, createdAt: earlier },
    // Amman's anesthesia lead, so a visitor sees both labels: the seeded anesthesia clinician
    // (the account the entry's Anesthesia field copies), a member who is on no seeded case.
    { id: id("mission_roles", "amman:rana:anesthesia_lead"), missionId: missions.amman.id, scopeKey: missions.amman.id, userId: staff.rana.id, role: "anesthesia_lead", addedById: staff.amira.id, createdAt: earlier },
  ];
  // `id` counts repeats of a key (a second call gives another id): each id is asked for once.
  const staffIds: Record<string, string> = {
    salma: id("mission_local_staff", "amman:salma"),
    tariq: id("mission_local_staff", "irbid:tariq"),
  };
  const localStaff: MyCasesSample["localStaff"] = [
    { id: staffIds.salma, missionId: missions.amman.id, scopeKey: missions.amman.id, name: "Salma Qasem", role: "Nurse anesthetist", createdById: staff.amira.id, createdAt: earlier, updatedAt: earlier },
    { id: staffIds.tariq, missionId: missions.irbid.id, scopeKey: missions.irbid.id, name: "Tariq Hamdan", role: "Anesthesia technician", createdById: staff.amira.id, createdAt: earlier, updatedAt: earlier },
  ];
  const staffNames: Record<string, string> = { salma: "Salma Qasem", tariq: "Tariq Hamdan" };

  const ammanToday: CasePlan[] = [
    {
      key: "amman:rania",
      patient: patients.rania,
      operation: "Total knee replacement, left",
      day: today,
      room: "OR 1",
      position: 1,
      minutes: 120,
      people: [{ role: "surgeon", person: staff.james }, { role: "anesthesia_provider", localStaffKey: "salma" }],
    },
    {
      key: "amman:daniel",
      patient: patients.daniel,
      operation: "Achilles tendon repair, right",
      day: today,
      room: "OR 1",
      position: 2,
      minutes: 90,
      people: [{ role: "surgeon", person: staff.sara }, { role: "assistant", person: staff.omar }],
    },
  ];
  const irbidDays: CasePlan[] = [
    { key: "irbid:yusuf", patient: patients.yusuf, operation: "Wound review and dressing change", day: irbidStart, room: "Clinic room", position: 1, minutes: 30, people: [{ role: "surgeon", person: staff.omar }, { role: "anesthesia_provider", localStaffKey: "tariq" }] },
    { key: "irbid:mariam", patient: patients.mariam, operation: "Removal of external fixator", day: addDays(irbidStart, 1), room: "Clinic room", position: 1, minutes: 45, people: [{ role: "surgeon", person: staff.omar }, { role: "anesthesia_provider", localStaffKey: "tariq" }] },
    { key: "irbid:fatima", patient: patients.fatima, operation: "Biopsy, left thigh mass", day: addDays(irbidStart, 2), room: "Clinic room", position: 1, minutes: 40, people: [{ role: "surgeon", person: staff.omar }] },
    { key: "irbid:omid", patient: patients.omid, operation: "Knee arthroscopy, right", day: addDays(irbidStart, 3), room: "Clinic room", position: 1, minutes: 60, people: [{ role: "surgeon", person: staff.james }, { role: "anesthesia_provider", localStaffKey: "tariq" }] },
    { key: "irbid:ahmad", patient: patients.ahmad, operation: "Clubfoot cast change", day: addDays(irbidStart, 4), room: "Clinic room", position: 1, minutes: 30, people: [{ role: "surgeon", person: staff.lina }, { role: "assistant", person: staff.sara }] },
  ];

  const cases: MyCasesSample["cases"] = [];
  const assignments: MyCasesSample["assignments"] = [];
  const addPlan = (p: CasePlan, mission: { id: string }, confirmed: boolean, by: Person) => {
    const caseId = id("surgical_cases", p.key);
    // The case's maker is its surgeon at Amman (who holds the chart already), the planner at Irbid.
    const maker = mission === missions.amman ? (p.people.find((w) => w.role === "surgeon")?.person ?? by) : by;
    cases.push({
      id: caseId,
      patientId: p.patient.id,
      missionId: mission.id,
      operation: p.operation,
      status: "planned",
      createdAt: earlier,
      createdById: maker.id,
      createdByName: maker.name,
      deviceId: "web",
      receivedAt: earlier,
      updatedAt: earlier,
      plannedOn: p.day,
      room: p.room,
      listPosition: p.position,
      plannedMinutes: p.minutes,
      ...(confirmed ? { confirmedAt: earlier, confirmedById: by.id, confirmedByName: by.name } : {}),
      planChangedAt: earlier,
      planChangedByName: by.name,
    });
    p.people.forEach((who, i) => {
      assignments.push({
        id: id("case_assignments", `${p.key}:${i}`),
        caseId,
        patientId: p.patient.id,
        missionId: mission.id,
        scopeKey: mission.id,
        userId: who.person?.id ?? null,
        name: who.person?.name ?? (who.localStaffKey ? staffNames[who.localStaffKey]! : who.name!),
        localStaffId: who.localStaffKey ? staffIds[who.localStaffKey]! : null,
        role: who.role,
        state: "on",
        via: "planner",
        addedById: by.id,
        addedByName: by.name,
        publishedAt: earlier,
        createdAt: earlier,
        updatedAt: earlier,
      });
    });
  };
  for (const p of ammanToday) addPlan(p, missions.amman, true, staff.sara);
  for (const p of irbidDays) addPlan(p, missions.irbid, false, staff.huda);

  const summary = (plans: CasePlan[], told: string[]): PublicationSummary => ({
    newCases: plans.length,
    moved: 0,
    cancelled: 0,
    putOn: plans.reduce((n, p) => n + p.people.length, 0),
    takenOff: 0,
    told,
  });
  const publications: MyCasesSample["publications"] = [
    {
      id: id("case_list_publications", `amman:${today}`),
      missionId: missions.amman.id,
      scopeKey: missions.amman.id,
      day: today,
      publishedById: staff.sara.id,
      publishedByName: staff.sara.name,
      publishedAt: earlier,
      summary: summary(ammanToday, [staff.james.name, staff.omar.name].sort()),
    },
    ...irbidDays.map((p, i) => ({
      id: id("case_list_publications", `irbid:${i}`),
      missionId: missions.irbid.id,
      scopeKey: missions.irbid.id,
      day: p.day,
      publishedById: staff.huda.id,
      publishedByName: staff.huda.name,
      publishedAt: earlier,
      summary: summary([p], p.people.flatMap((w) => (w.person ? [w.person.name] : [])).sort()),
    })),
  ];

  // Tomorrow's draft at Amman: two new cases with their surgeons, not yet published.
  const stamp: DraftStamp = { by: staff.sara.id, byName: staff.sara.name, at: new Date(now.getTime() - 3_600_000).toISOString() };
  const data: DraftData = emptyDraft(new Date(now.getTime() - 2 * 3_600_000).toISOString());
  const draftCase = (key: string, patient: PatientRef, operation: string, room: string, position: number, minutes: number, surgeon: Person) => {
    const caseId = id("surgical_cases", key);
    data.cases[caseId] = {
      new: { patientId: patient.id, operation, stamp },
      fields: { plannedOn: tomorrow, room, listPosition: position, plannedMinutes: minutes },
      stamps: { plannedOn: stamp, room: stamp, listPosition: stamp, plannedMinutes: stamp },
    };
    data.assignments[id("case_assignments", `${key}:0`)] = { op: "add", caseId, userId: surgeon.id, name: surgeon.name, role: "surgeon", stamp };
  };
  draftCase("amman:draft:mahmoud", patients.mahmoud, "Intramedullary nailing, right tibia", "OR 1", 1, 120, staff.omar);
  draftCase("amman:draft:hassan", patients.hassan, "Lumbar decompression L4-L5", "OR 2", 1, 150, staff.youssef);
  const drafts: MyCasesSample["drafts"] = [
    {
      id: id("case_list_drafts", `amman:${tomorrow}`),
      missionId: missions.amman.id,
      scopeKey: missions.amman.id,
      day: tomorrow,
      data,
      editedById: staff.sara.id,
      editedByName: staff.sara.name,
      editedAt: new Date(stamp.at),
      editedOn: "web",
      // Already reminded: the seed doesn't send a reminder on its first minute.
      remindedAt: new Date(stamp.at),
      createdAt: new Date(stamp.at),
    },
  ];

  // ── Round 2 (contract: Round 2) ──
  // Room teams at Amman, published: today's OR 1 and tomorrow's two rooms.
  const team = (day: string, room: string, role: "surgeon" | "anesthesia" | "assistant", who: Person | { localStaffKey: string }) => ({
    id: id("case_room_teams", `amman:${day === today ? "today" : "tomorrow"}:${room}:${role}`),
    missionId: missions.amman.id,
    scopeKey: missions.amman.id,
    day,
    room,
    role,
    userId: "id" in who ? who.id : null,
    localStaffId: "localStaffKey" in who ? staffIds[who.localStaffKey]! : null,
    name: "name" in who ? who.name : staffNames[who.localStaffKey]!,
    publishedAt: earlier,
    publishedById: staff.sara.id,
    publishedByName: staff.sara.name,
    createdAt: earlier,
    updatedAt: earlier,
  });
  const roomTeams: MyCasesSample["roomTeams"] = [
    team(today, "OR 1", "anesthesia", { localStaffKey: "salma" }),
    team(today, "OR 1", "assistant", staff.omar),
    team(tomorrow, "OR 1", "surgeon", staff.omar),
    team(tomorrow, "OR 1", "anesthesia", { localStaffKey: "salma" }),
    team(tomorrow, "OR 2", "surgeon", staff.youssef),
  ];
  // Four finished cases earlier in the mission, with times, so durations have something to show
  // (three of one operation by one surgeon: the operation-and-surgeon median appears).
  const finished: Array<{ key: string; patient: PatientRef; operation: string; daysBack: number; minutes: number; surgeon: Person }> = [
    { key: "amman:done:1", patient: patients.fatima, operation: "Knee arthroscopy, right", daysBack: 3, minutes: 55, surgeon: staff.james },
    { key: "amman:done:2", patient: patients.omid, operation: "Knee arthroscopy, right", daysBack: 2, minutes: 65, surgeon: staff.james },
    { key: "amman:done:3", patient: patients.ahmad, operation: "Knee arthroscopy, right", daysBack: 1, minutes: 60, surgeon: staff.james },
    { key: "amman:done:4", patient: patients.yusuf, operation: "Achilles tendon repair, right", daysBack: 1, minutes: 85, surgeon: staff.sara },
  ];
  finished.forEach((f, i) => {
    const caseId = id("surgical_cases", f.key);
    const day = addDays(today, -f.daysBack);
    const startedAt = new Date(now.getTime() - f.daysBack * 86_400_000 - (6 - i) * 3_600_000);
    const endedAt = new Date(startedAt.getTime() + f.minutes * 60_000);
    cases.push({
      id: caseId,
      patientId: f.patient.id,
      missionId: missions.amman.id,
      operation: f.operation,
      status: "signed",
      createdAt: startedAt,
      createdById: f.surgeon.id,
      createdByName: f.surgeon.name,
      deviceId: "web",
      receivedAt: startedAt,
      updatedAt: endedAt,
      plannedOn: day,
      room: "OR 2",
      listPosition: 1,
      plannedMinutes: null,
      confirmedAt: startedAt,
      confirmedById: staff.sara.id,
      confirmedByName: staff.sara.name,
      startedAt,
      endedAt,
      signedAt: endedAt,
      signedById: f.surgeon.id,
      signedByName: f.surgeon.name,
      planChangedAt: startedAt,
      planChangedByName: staff.sara.name,
    });
    assignments.push({
      id: id("case_assignments", `${f.key}:0`),
      caseId,
      patientId: f.patient.id,
      missionId: missions.amman.id,
      scopeKey: missions.amman.id,
      userId: f.surgeon.id,
      name: f.surgeon.name,
      role: "surgeon",
      state: "on",
      via: "planner",
      addedById: staff.sara.id,
      addedByName: staff.sara.name,
      publishedAt: startedAt,
      createdAt: startedAt,
      updatedAt: startedAt,
    });
  });
  // What was planned when the cleared patients were cleared (Q41).
  const clearingPlans: MyCasesSample["clearingPlans"] = [
    { patientId: patients.rania.id, plannedOperation: "Total knee replacement, left", plannedMinutes: 120 },
    { patientId: patients.daniel.id, plannedOperation: "Achilles tendon repair, right", plannedMinutes: 90 },
    { patientId: patients.hassan.id, plannedOperation: "Lumbar decompression L4-L5", plannedMinutes: 150 },
  ];
  return { settings, roles, localStaff, cases, assignments, drafts, publications, roomTeams, clearingPlans };
}
