// apps/web/components/patient-chart/anesthesia/testing/madeUpCase.ts
// A made-up, signed case for render tests: rounds, doses (one struck and replaced), fluids, a
// checklist pause, a controlled-drug line and an assessment. Only tests import this file.
// Dose numbers are arbitrary: they stand for "what someone typed".
//
// Round 2: the same case with two drips (one with a struck stop and its replacement, one never
// stopped) and a handoff, and a made-up short case. The rates are arbitrary too.
import {
  type AnesthesiaAssessmentRow,
  type CaseRecordResponse,
  type SurgicalCaseRow,
} from "@firstline/shared/anesthesia";
import { checklist, dose, event, fluid, handoff, infusionStep, iso, monitors, reading } from "@firstline/shared/anesthesia/testing";

const server = {
  patientId: "patient-1",
  receivedAt: iso("14:00"),
  updatedAt: iso("14:00"),
  struckById: null,
  replaces: null,
  addendum: false,
  uploadedById: null,
};
const row = <T extends object>(entry: T, over: Record<string, unknown> = {}) => ({ ...entry, ...server, ...over });

export function madeUpAssessment(over: Partial<AnesthesiaAssessmentRow> = {}): AnesthesiaAssessmentRow {
  return {
    ...server,
    id: "assessment-1",
    caseId: null,
    happenedAt: iso("09:00"),
    enteredAt: iso("09:00"),
    authorId: "user-2",
    authorName: "Dr Made-up Assessor",
    deviceId: "web",
    status: "final",
    struckAt: null,
    struckByName: null,
    asaClass: 2,
    asaEmergency: false,
    airway: { mallampati: "2", mouth_opening: "normal" },
    lastSolidsAt: iso("01:00"),
    lastClearFluidsAt: iso("07:00"),
    history: { blood_pressure: "yes", diabetes: "no" },
    plan: "Spinal",
    consentNoted: true,
    ready: true,
    note: null,
    ...over,
  } as AnesthesiaAssessmentRow;
}

export function madeUpCase(over: Partial<SurgicalCaseRow> = {}): CaseRecordResponse {
  const surgicalCase = {
    id: "case-1",
    patientId: "patient-1",
    encounterId: null,
    missionId: null,
    hospital: "Sample Field Hospital",
    operation: "Made-up tibial nail",
    staffingMode: "surgeon_led",
    technique: "Spinal",
    templateKey: "spinal",
    monitors: monitors("pulse_oximeter", "bp_cuff"),
    skippedSteps: [],
    noSeparateWatcher: true,
    status: "signed",
    chartingUserId: "user-1",
    chartingUserName: "Dr Made-up Charter",
    chartingDeviceId: "device-1",
    chartingSince: iso("13:55"),
    createdAt: iso("13:55"),
    createdById: "user-1",
    createdByName: "Dr Made-up Charter",
    deviceId: "device-1",
    signedAt: iso("15:40"),
    signedById: "user-1",
    signedByName: "Dr Made-up Charter",
    receivedAt: iso("13:55"),
    updatedAt: iso("15:40"),
    ...over,
  } as SurgicalCaseRow;

  const staff = {
    id: "staff-1",
    caseId: "case-1",
    patientId: "patient-1",
    userId: null,
    name: "Dr Made-up Surgeon",
    role: "surgeon",
    providerType: null,
    fromAt: iso("14:00"),
    untilAt: iso("15:30"),
    createdAt: iso("14:00"),
    authorId: "user-1",
    authorName: "Dr Made-up Charter",
    deviceId: "device-1",
    status: "final",
    struckAt: null,
    struckById: null,
    struckByName: null,
    uploadedById: null,
    receivedAt: iso("14:00"),
    updatedAt: iso("14:00"),
  };

  return {
    case: surgicalCase,
    staff: [staff],
    events: [
      row(event("anesthesia_start", "14:00", { id: "e-start" })),
      row(event("incision", "14:20", { id: "e-incision" })),
      row(event("note", "14:35", { id: "e-note", detail: "Tourniquet up" })),
    ],
    doses: [
      row(dose("Madeupcaine", 70, "mg", "14:05", { id: "d-wrong", status: "entered_in_error", struckAt: iso("14:07"), struckByName: "Dr Made-up Charter" })),
      row(dose("Madeupcaine", 50, "mg", "14:05", { id: "d-right" }), { replaces: "d-wrong" }),
      row(dose("Samplecillin", 2, "g", "14:02", { id: "d-abx" })),
    ],
    fluids: [row(fluid("fluid_in", 500, "14:10", { id: "f-1" })), row(fluid("blood_loss", 150, "14:45", { id: "f-2" }))],
    readings: [
      row(reading("14:00", { id: "r-1" })),
      row(reading("14:05", { id: "r-2", systolic: 104, diastolic: 61, pulse: 88 })),
      row(reading("14:30", { id: "r-3", systolic: 230, diastolic: 15, pulse: 64 })),
    ],
    checklists: [row(checklist("checklist_1", "13:58", { id: "c-1", answers: {} }))],
    controlledDrugs: [],
    assessments: [],
  } as unknown as CaseRecordResponse;
}

export const MADE_UP_RECEIVER_ID = "user-9";

/** The made-up case with two drips, a struck stop beside its replacement, and a handoff. */
export function madeUpRound2Case(over: Partial<SurgicalCaseRow> = {}): CaseRecordResponse {
  const base = madeUpCase({ missionId: "mission-1", ...over });
  return {
    ...base,
    infusionSteps: [
      row(infusionStep("start", "Madeupofol", "14:10", { id: "drip-a", rate: 7, rateUnit: "ml/h", strength: "10 mg/mL", route: "IV" })),
      row(infusionStep("rate", "Madeupofol", "14:35", { id: "a-rate", infusionId: "drip-a", rate: 11, rateUnit: "ml/h" })),
      row(
        infusionStep("stop", "Madeupofol", "15:10", {
          id: "a-stop-wrong",
          infusionId: "drip-a",
          total: 31,
          totalUnit: "mg",
          totalSource: "typed",
          status: "entered_in_error",
          struckAt: iso("15:12"),
          struckByName: "Dr Made-up Charter",
        }),
      ),
      row(infusionStep("stop", "Madeupofol", "15:10", { id: "a-stop", infusionId: "drip-a", total: 13, totalUnit: "ml", totalSource: "typed" }), { replaces: "a-stop-wrong" }),
      row(infusionStep("start", "Samplamine", "14:20", { id: "drip-b", rate: 0.0125, rateUnit: "mcg/kg/min" })),
    ],
    handoffs: [
      row(
        handoff("Recovery area", "15:20", {
          id: "h-1",
          wentToNote: "bed 3",
          receiverUserId: MADE_UP_RECEIVER_ID,
          receiverName: "Nurse Made-up Receiver",
          receiverRole: "recovery nurse",
        }),
      ),
    ],
  } as unknown as CaseRecordResponse;
}

/** A made-up, signed short case: a line placed, a start, an end and a note, no dose. */
export function madeUpShortCase(over: Partial<SurgicalCaseRow> = {}): CaseRecordResponse {
  const base = madeUpCase({
    id: "case-short",
    kind: "short",
    shortKind: "line",
    operation: "Line placement",
    hospital: "Ward 2, bed 4",
    staffingMode: null,
    monitors: null,
    templateKey: "",
    technique: "",
    noSeparateWatcher: false,
    ...over,
  });
  return {
    ...base,
    staff: [],
    events: [
      row(event("anesthesia_start", "10:05", { id: "s-start", caseId: "case-short" })),
      row(event("note", "10:12", { id: "s-note", caseId: "case-short", detail: "Made-up note about the line" })),
      row(event("anesthesia_end", "10:25", { id: "s-end", caseId: "case-short" })),
    ],
    doses: [],
    fluids: [],
    readings: [],
    checklists: [],
    infusionSteps: [],
    handoffs: [row(handoff("Ward", "10:30", { id: "s-h", caseId: "case-short" }))],
  } as unknown as CaseRecordResponse;
}
