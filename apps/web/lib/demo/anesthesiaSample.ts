// apps/web/lib/demo/anesthesiaSample.ts
//
// The one anesthesia record a demo server starts with: a finished, signed, made-up case, so the
// web chart and the phone have a page, a struck entry, the checklist pauses and a Missing list
// to show before a visitor charts anything (the demo has the anesthesia record on; see
// BETA_FEATURES_ON_IN_DEMO in @firstline/shared/beta-features).
//
// It is a record of something that never happened, not an example to follow:
//   - Every person is invented. The case is charted on the surgeon's sign-in with a watcher
//     who has no account (plan, mode 2), which is why every entry carries the surgeon's name.
//   - ONE dose line. A seeded dose must come from a source the plan already cites
//     (docs/features/anesthesia/research/01-clinical.md), applied to the patient's seeded
//     weight. That file cites one such number (see KETAMINE_IV_MG_PER_KG below); no other drug
//     is seeded, because no other number could be sourced.
//   - No limit-table choice is seeded: the local anesthetic check stays off until someone
//     picks a table.
//   - Readings are plain made-up numbers. Nothing here is drawn or worded differently because
//     of a value.
//
// A second case is running when the seed has finished (anesthesiaRunningSample, at the end of
// this file): one of today's list, with the "Anesthesia start" step and rounds, and no dose.
//
// The assessment before (anesthesiaSampleAssessment, below) is as made-up as the case: one
// assessment of the same patient, written an hour before the case by the same surgeon, so the
// open case has key facts to show and the new airway question has an answer. It carries no
// dose and no fasting time; its class and findings are picked answers of the form, not values.
//
// Round 2 adds two things, both as made-up as the rest (see the end of this file for the
// second):
//   - where the patient went after the signed case and who took over: the recovery area, and a
//     nurse who has no account, named by typed text;
//   - a signed short case on the same patient earlier that morning: a line placed, with a start,
//     a note and an end, and NO dose.
// NO drip is seeded. A rate is a dose, and the one source the sample cites gives none: MSF,
// Essential drugs, "Ketamine, injectable" names infusion as a way to give the ampoule and
// gives its maintenance as repeated injections, with no rate for an infusion (quoted in
// docs/features/anesthesia/research/01-clinical.md, section 5, "No infusion rate"). No rate is
// made up for a public server, so a drip is shown on pictures of a local case instead.
//
// The rows are written the way lib/anesthesia/service.ts writes them (createCase, createStaff,
// createCharted with a correction, updateCase to signed), with seed ids, so a reset writes the
// same rows again. No imports from scripts/, no environment, no random ids (seed.test.ts).
import { AIRWAY_EXPECTED_DIFFICULT_KEY, HANDOFF_DESTINATION_LABELS, SHORT_CASE_KIND_LABELS, WEB_DEVICE_ID } from "@firstline/shared/anesthesia";
import { todayIn } from "@firstline/shared/my-cases";
import type * as t from "@/db/schema";

/**
 * MSF, Essential drugs, "Ketamine, injectable": 2 mg/kg IV, "Child and adult"
 * (https://medicalguidelines.msf.org/en/viewport/EssDr/english/ketamine-injectable-16682848.html),
 * as cited in docs/features/anesthesia/research/01-clinical.md, section 5, "Weight-based dosing".
 * Used for the one seeded dose line and nowhere else: the app itself never works out a dose.
 */
export const KETAMINE_IV_MG_PER_KG = 2;

/** The device the made-up case was charted on. */
export const SAMPLE_DEVICE_ID = "demo-seed-phone";

/** The case starts at this hour (UTC) of its day: mid-morning in Amman, where the demo clinic is. */
const START_HOUR_UTC = 7;

const MINUTE_MS = 60_000;

export interface AnesthesiaSampleInput {
  /** seedIds() of the running seed: the same key gives the same id on every run. */
  id: (table: string, key: string) => string;
  patientId: string;
  /** The weight the seed put on this patient's chart, in kg. */
  weightKg: number;
  /** The seeded doctor who operated, charted (on their sign-in) and signed. */
  surgeon: { id: string; name: string };
  missionId: string | null;
  hospital: string | null;
  /** Any moment of the day the case happened on. */
  day: Date;
  /**
   * The clock of the mission's case list, when the seed writes one (lib/demo/myCasesSample.ts).
   * A short case is listed under the day it was made on that clock; none: UTC, as the service
   * reads it (lib/anesthesia/round2Cases.ts shortCaseDayFor).
   */
  timeZone?: string | null;
}

export interface AnesthesiaSample {
  surgicalCase: typeof t.surgicalCases.$inferInsert;
  staff: Array<typeof t.caseStaff.$inferInsert>;
  events: Array<typeof t.caseEvents.$inferInsert>;
  doses: Array<typeof t.caseDoses.$inferInsert>;
  fluids: Array<typeof t.caseFluids.$inferInsert>;
  readings: Array<typeof t.caseReadings.$inferInsert>;
  checklist: Array<typeof t.caseChecklist.$inferInsert>;
  /** Round 2: where the patient went and who took over. One line, charted before the signature. */
  handoffs: Array<typeof t.caseHandoffs.$inferInsert>;
}

/** Minute of the case → pulse, systolic, diastolic, SpO2, "responds to voice?". Made up. */
const ROUNDS: ReadonlyArray<readonly [number, number, number, number, number, "yes" | "no"]> = [
  [5, 84, 128, 82, 98, "yes"],
  [10, 92, 138, 86, 98, "no"],
  [15, 96, 142, 88, 97, "no"],
  [20, 94, 140, 88, 98, "no"],
  [25, 92, 136, 86, 98, "no"],
  // No round at minute 30: it shows on the Missing list as a stretch without one.
  [35, 90, 134, 84, 98, "no"],
  [40, 88, 130, 84, 98, "yes"],
  [45, 86, 128, 82, 99, "yes"],
];

/** The moment the case starts, on its day. */
const startOf = (day: Date) => Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), START_HOUR_UTC);

/** The assessment is written this long before the case starts. */
const ASSESSED_MINUTES_BEFORE = 60;

/**
 * The one assessment before, on the sample case's patient. It belongs to the patient (no case
 * id), as an assessment made on the web chart does, so the case reads it as the patient's
 * newest. Every answer is one of the form's own options
 * (packages/shared/src/anesthesia/webAssessment.ts):
 *   - an ASA class and a plan, so it can say Ready;
 *   - two airway findings that are not "normal" (a Mallampati class, teeth missing), two that
 *     are, and the question "Airway expected to be difficult" answered no;
 *   - two history items answered yes and two answered no.
 * No fasting time: that would be a number of hours nobody has cited.
 */
export function anesthesiaSampleAssessment(input: AnesthesiaSampleInput): typeof t.anesthesiaAssessments.$inferInsert {
  const { id, patientId, surgeon } = input;
  const assessedAt = new Date(startOf(input.day) - ASSESSED_MINUTES_BEFORE * MINUTE_MS);
  return {
    id: id("anesthesia_assessments", `${patientId}:before-closed-reduction`),
    patientId,
    caseId: null,
    happenedAt: assessedAt,
    enteredAt: assessedAt,
    receivedAt: assessedAt,
    updatedAt: assessedAt,
    authorId: surgeon.id,
    authorName: surgeon.name,
    // Assessments are written on the web chart.
    deviceId: WEB_DEVICE_ID,
    uploadedById: surgeon.id,
    asaClass: 2,
    asaEmergency: false,
    airway: {
      mallampati: "2",
      mouth_opening: "normal",
      neck_movement: "normal",
      teeth: "missing",
      [AIRWAY_EXPECTED_DIFFICULT_KEY]: "no",
    },
    lastSolidsAt: null,
    lastClearFluidsAt: null,
    history: { lungs: "yes", smoker: "yes", own_problem: "no", family_problem: "no" },
    // The technique the case was then done with.
    plan: "General",
    consentNoted: true,
    ready: true,
    note: null,
  };
}

export function anesthesiaSampleCase(input: AnesthesiaSampleInput): AnesthesiaSample {
  const { id, patientId, surgeon } = input;
  const start = startOf(input.day);
  const at = (minute: number) => new Date(start + minute * MINUTE_MS);
  const caseId = id("surgical_cases", `${patientId}:closed-reduction`);

  /** The columns every charted entry has. `key` names the row within the case. */
  const entry = (table: string, key: string, minute: number, enteredMinute = minute) => ({
    id: id(table, `${caseId}:${key}`),
    caseId,
    patientId,
    happenedAt: at(minute),
    enteredAt: at(enteredMinute),
    receivedAt: at(enteredMinute),
    updatedAt: at(enteredMinute),
    authorId: surgeon.id,
    authorName: surgeon.name,
    deviceId: SAMPLE_DEVICE_ID,
    uploadedById: surgeon.id,
  });
  /** An entry that a later one corrected: kept, marked, with who struck it and when (plan D8). */
  const struck = (minute: number) => ({
    status: "entered_in_error" as const,
    struckAt: at(minute),
    struckById: surgeon.id,
    struckByName: surgeon.name,
    updatedAt: at(minute),
  });

  const surgicalCase: AnesthesiaSample["surgicalCase"] = {
    id: caseId,
    patientId,
    encounterId: null,
    missionId: input.missionId,
    hospital: input.hospital,
    operation: "Closed reduction and long leg cast, right tibia",
    staffingMode: "surgeon_led",
    technique: "General",
    templateKey: "ketamine",
    monitors: {
      pulse_oximeter: { inUse: true, reason: "" },
      bp_cuff: { inUse: true, reason: "" },
      ecg: { inUse: false, reason: "Not available here" },
      capnography: { inUse: false, reason: "Not available here" },
      temperature: { inUse: false, reason: "Not needed for this case" },
    },
    // Nothing is cut and no tourniquet is used: the person skipped those steps.
    skippedSteps: ["incision", "tourniquet_up", "tourniquet_down"],
    noSeparateWatcher: false,
    status: "signed",
    chartingUserId: surgeon.id,
    chartingUserName: surgeon.name,
    chartingDeviceId: SAMPLE_DEVICE_ID,
    chartingSince: at(0),
    createdAt: at(0),
    createdById: surgeon.id,
    createdByName: surgeon.name,
    deviceId: SAMPLE_DEVICE_ID,
    signedAt: at(60),
    signedById: surgeon.id,
    signedByName: surgeon.name,
    receivedAt: at(0),
    updatedAt: at(60),
  };

  const staffRow = (key: string, over: Pick<AnesthesiaSample["staff"][number], "userId" | "name" | "role">) => ({
    id: id("case_staff", `${caseId}:${key}`),
    caseId,
    patientId,
    providerType: null,
    fromAt: at(0),
    untilAt: at(45),
    createdAt: at(0),
    receivedAt: at(0),
    updatedAt: at(0),
    authorId: surgeon.id,
    authorName: surgeon.name,
    deviceId: SAMPLE_DEVICE_ID,
    uploadedById: surgeon.id,
    ...over,
  });
  const staff: AnesthesiaSample["staff"] = [
    staffRow("surgeon", { userId: surgeon.id, name: surgeon.name, role: "surgeon" }),
    // The watcher has no account: named by typed text, as the plan describes for mode 2.
    staffRow("watcher", { userId: null, name: "Rami Sabbagh, nurse", role: "watcher" }),
  ];

  const event = (kind: string, minute: number, detail: string | null = null) => ({
    ...entry("case_events", kind === "note" ? `note:${minute}` : kind, minute),
    kind,
    detail,
  });
  const events: AnesthesiaSample["events"] = [
    event("anesthesia_start", 5),
    event("induction", 7),
    event("note", 30, "Cast applied"),
    event("surgery_end", 38),
    event("handover", 44, "To the recovery nurse"),
    event("anesthesia_end", 45),
  ];

  // The three pauses of the checklist: the first two were done, the third was not, so the
  // Missing list has it. Ticks and answers as the phone saves them ("done" for a tick).
  const checklist: AnesthesiaSample["checklist"] = [
    {
      ...entry("case_checklist", "checklist_1", 2),
      pause: "checklist_1",
      answers: {
        identity: "done",
        site_marked: "Yes",
        machine_check: "done",
        oximeter: "done",
        // The seeded chart lists an allergy for this patient.
        allergy: "Yes",
        airway: "No",
        blood_loss: "No",
      },
    },
    {
      ...entry("case_checklist", "checklist_2", 12),
      pause: "checklist_2",
      answers: {
        introductions: "done",
        confirm_patient: "done",
        antibiotic: "Not applicable",
        surgeon_events: "done",
        anaesthetist_events: "done",
        nursing_events: "done",
        imaging: "Yes",
      },
    },
  ];

  const doses: AnesthesiaSample["doses"] = [
    {
      ...entry("case_doses", "ketamine", 7),
      drug: "Ketamine",
      drugKey: "ketamine",
      strength: null,
      // KETAMINE_IV_MG_PER_KG (MSF, see above) × the weight on the seeded chart.
      dose: KETAMINE_IV_MG_PER_KG * input.weightKg,
      unit: "mg",
      route: "IV",
      // Mode 2: the surgeon calls the dose out and the watcher reads it back.
      calledOutBy: surgeon.name,
      readBack: true,
      withEpinephrine: false,
      volumeMl: null,
      mgPerMl: null,
    },
  ];

  // One bag of fluid, first typed with a zero too many and corrected a minute later: the struck
  // entry stays on the record beside the one that replaced it, and only the second is added up.
  const wrongFluid = entry("case_fluids", "fluid-in:typo", 8);
  const fluids: AnesthesiaSample["fluids"] = [
    { ...wrongFluid, ...struck(9), kind: "fluid_in", label: "Ringer's lactate", volumeMl: 5000 },
    {
      ...entry("case_fluids", "fluid-in", 8, 9),
      kind: "fluid_in",
      label: "Ringer's lactate",
      volumeMl: 500,
      replaces: wrongFluid.id,
    },
  ];

  const readings: AnesthesiaSample["readings"] = ROUNDS.map(
    ([minute, pulse, systolic, diastolic, spo2, respondsToVoice]) => ({
      ...entry("case_readings", `round:${minute}`, minute),
      pulse,
      systolic,
      diastolic,
      spo2,
      etco2: null,
      respiration: null,
      temperature: null,
      respondsToVoice,
    }),
  );

  // Where the patient went and who took over (round 2), charted a minute after the end and
  // before the signature. The person who took over has no account: a typed name and a typed
  // role, so no lead's label stands after it. The destination is one of the built-in list, with
  // its label as it was shown.
  const handoffs: AnesthesiaSample["handoffs"] = [
    {
      ...entry("case_handoffs", "handoff", 46),
      wentTo: "recovery_area",
      wentToLabel: HANDOFF_DESTINATION_LABELS.recovery_area,
      wentToNote: null,
      receiverUserId: null,
      receiverName: "Hala Yacoub",
      receiverRole: "recovery nurse",
    },
  ];

  return { surgicalCase, staff, events, doses, fluids, readings, checklist, handoffs };
}

// ── A short case, signed ─────────────────────────────────────────────────────────────────────
//
// Anesthesia work outside an operation (round 2, plan D9): a line placed on the same patient
// forty minutes before the signed case above, by the same surgeon on their own sign-in. The row
// is what POST /api/anesthesia/cases stores for a short case (validateCaseCreate in
// @firstline/shared/anesthesia: no staffing mode, no monitors, no template, made running and so
// started when it was made; listed under the day it was made), then signed.
//
// It has a start, a note and an end, which is all its Missing list asks of a line. NO dose, no
// fluid, no reading, no drip, no handoff and no staff row: nothing on it is a number.

/** The short case is made this long before the signed case starts; its entries follow. */
const SHORT_CASE_MINUTES_BEFORE = 40;

export interface AnesthesiaShortSample {
  surgicalCase: typeof t.surgicalCases.$inferInsert;
  events: Array<typeof t.caseEvents.$inferInsert>;
}

export function anesthesiaSampleShortCase(input: AnesthesiaSampleInput): AnesthesiaShortSample {
  const { id, patientId, surgeon } = input;
  const start = startOf(input.day) - SHORT_CASE_MINUTES_BEFORE * MINUTE_MS;
  const at = (minute: number) => new Date(start + minute * MINUTE_MS);
  const caseId = id("surgical_cases", `${patientId}:short-line`);
  const SIGNED_MINUTE = 14;

  const surgicalCase: AnesthesiaShortSample["surgicalCase"] = {
    id: caseId,
    patientId,
    encounterId: null,
    missionId: input.missionId,
    hospital: input.hospital,
    kind: "short",
    shortKind: "line",
    // Nothing was typed as its line, so it is the kind's own label.
    operation: SHORT_CASE_KIND_LABELS.line,
    staffingMode: null,
    technique: "",
    templateKey: "",
    monitors: null,
    skippedSteps: [],
    noSeparateWatcher: false,
    status: "signed",
    plannedOn: todayIn(input.timeZone ?? null, at(0)),
    startedAt: at(0),
    // Signed while running: the case ended when it was signed (updateCase).
    endedAt: at(SIGNED_MINUTE),
    chartingUserId: surgeon.id,
    chartingUserName: surgeon.name,
    chartingDeviceId: SAMPLE_DEVICE_ID,
    chartingSince: at(0),
    createdAt: at(0),
    createdById: surgeon.id,
    createdByName: surgeon.name,
    deviceId: SAMPLE_DEVICE_ID,
    signedAt: at(SIGNED_MINUTE),
    signedById: surgeon.id,
    signedByName: surgeon.name,
    receivedAt: at(0),
    updatedAt: at(SIGNED_MINUTE),
  };

  const event = (kind: string, minute: number, detail: string | null = null) => ({
    id: id("case_events", `${caseId}:${kind}`),
    caseId,
    patientId,
    happenedAt: at(minute),
    enteredAt: at(minute),
    receivedAt: at(minute),
    updatedAt: at(minute),
    authorId: surgeon.id,
    authorName: surgeon.name,
    deviceId: SAMPLE_DEVICE_ID,
    uploadedById: surgeon.id,
    kind,
    detail,
  });
  const events: AnesthesiaShortSample["events"] = [
    event("anesthesia_start", 1),
    event("note", 9, "Line placed in the left forearm and flushed"),
    event("anesthesia_end", 12),
  ];

  return { surgicalCase, events };
}

// ── A case that is running now ───────────────────────────────────────────────────────────────
//
// One case of today's Amman list (lib/demo/myCasesSample.ts plans it) is running when the seed
// has finished, so the Theatre list and My cases have a line from the anesthesia record to show.
// The list's own rows are not rewritten: the seed starts the case the way Start on the list does
// (lib/my-cases/cases.ts startCase: the case, its staff from the people on it, the patient's
// status) and adds a few entries on top.
//
//   - Surgeon-led, charted on the surgeon's sign-in with a watcher who has no account, like the
//     signed case above. The surgeon is the seeded doctor, so a visitor who enters as a
//     clinician is on the case and can chart on it.
//   - NO dose, no fluid and no assessment are seeded on it: only the "Anesthesia start" step and
//     rounds of plain made-up numbers. The checklist is not filled in either, so the Missing
//     list has lines to count.
//   - Its times are set from the moment the seed runs. A demo is seeded once a night, so later
//     in the day the line reads many hours since the start and an old last round. That is true
//     to what was charted.

/** The case began to run this long before the seed ran; the step and the rounds follow. */
const RUNNING_STARTED_MINUTES_AGO = 47;
const RUNNING_STEP_MINUTE = 3;

/** Minute of the case → pulse, systolic, diastolic, SpO2. Made up. */
const RUNNING_ROUNDS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [8, 78, 124, 78, 99],
  [13, 76, 120, 76, 99],
  [18, 74, 118, 74, 98],
  [23, 75, 116, 74, 98],
  [28, 73, 118, 76, 99],
  [33, 72, 120, 76, 98],
  [38, 74, 118, 72, 98],
  [43, 76, 118, 72, 98],
];

export interface AnesthesiaRunningInput {
  /** seedIds() of the running seed. */
  id: (table: string, key: string) => string;
  /** The planned case of today's list, and its patient. */
  caseId: string;
  patientId: string;
  /** The seeded doctor: the case's surgeon, who started it and charts on their sign-in. */
  surgeon: { id: string; name: string };
  /** Everyone on the case's list besides the surgeon, as Start writes them onto the record. */
  others: ReadonlyArray<{ userId: string | null; name: string; role: "surgeon" | "anesthesia_provider" | "supervisor" | "nurse" }>;
  /** The moment the seed runs. */
  now: Date;
}

export interface AnesthesiaRunningSample {
  /** What Start changes on the case's row. */
  caseUpdate: Partial<typeof t.surgicalCases.$inferInsert>;
  /** The patient's status once a case of theirs runs. */
  patientStatus: "Peri-Op / In Surgery";
  staff: Array<typeof t.caseStaff.$inferInsert>;
  events: Array<typeof t.caseEvents.$inferInsert>;
  readings: Array<typeof t.caseReadings.$inferInsert>;
}

export function anesthesiaRunningSample(input: AnesthesiaRunningInput): AnesthesiaRunningSample {
  const { id, caseId, patientId, surgeon } = input;
  const start = input.now.getTime() - RUNNING_STARTED_MINUTES_AGO * MINUTE_MS;
  const at = (minute: number) => new Date(start + minute * MINUTE_MS);
  const entry = (table: string, key: string, minute: number) => ({
    id: id(table, `${caseId}:running:${key}`),
    caseId,
    patientId,
    happenedAt: at(minute),
    enteredAt: at(minute),
    receivedAt: at(minute),
    updatedAt: at(minute),
    authorId: surgeon.id,
    authorName: surgeon.name,
    deviceId: SAMPLE_DEVICE_ID,
    uploadedById: surgeon.id,
  });
  const staffRow = (key: string, over: Pick<AnesthesiaRunningSample["staff"][number], "userId" | "name" | "role">) => ({
    id: id("case_staff", `${caseId}:running:${key}`),
    caseId,
    patientId,
    providerType: null,
    fromAt: at(0),
    createdAt: at(0),
    receivedAt: at(0),
    updatedAt: at(0),
    authorId: surgeon.id,
    authorName: surgeon.name,
    deviceId: SAMPLE_DEVICE_ID,
    uploadedById: surgeon.id,
    ...over,
  });

  return {
    caseUpdate: {
      status: "running",
      startedAt: at(0),
      staffingMode: "surgeon_led",
      monitors: {
        pulse_oximeter: { inUse: true, reason: "" },
        bp_cuff: { inUse: true, reason: "" },
        ecg: { inUse: false, reason: "Not available here" },
        capnography: { inUse: false, reason: "Not available here" },
        temperature: { inUse: false, reason: "Not needed for this case" },
      },
      noSeparateWatcher: false,
      chartingUserId: surgeon.id,
      chartingUserName: surgeon.name,
      chartingDeviceId: SAMPLE_DEVICE_ID,
      chartingSince: at(0),
      updatedAt: at(0),
    },
    patientStatus: "Peri-Op / In Surgery",
    staff: [
      staffRow("surgeon", { userId: surgeon.id, name: surgeon.name, role: "surgeon" }),
      ...input.others.map((who, i) => staffRow(`other:${i}`, { userId: who.userId, name: who.name, role: who.role })),
      // The watcher has no account: named by typed text, as on the signed case.
      staffRow("watcher", { userId: null, name: "Rami Sabbagh, nurse", role: "watcher" }),
    ],
    events: [{ ...entry("case_events", "anesthesia_start", RUNNING_STEP_MINUTE), kind: "anesthesia_start", detail: null }],
    readings: RUNNING_ROUNDS.map(([minute, pulse, systolic, diastolic, spo2]) => ({
      ...entry("case_readings", `round:${minute}`, minute),
      pulse,
      systolic,
      diastolic,
      spo2,
      etco2: null,
      respiration: null,
      temperature: null,
      respondsToVoice: null,
    })),
  };
}
