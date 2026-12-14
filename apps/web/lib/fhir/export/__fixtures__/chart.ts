// lib/fhir/export/__fixtures__/chart.ts
//
// A made-up chart with every kind of record the FHIR export maps, including the cases that must
// not leak (Telegram ids on the patient row, a draft note) and the ones that must keep their
// status (entered-in-error items). Shared by the export tests and the snapshot.

import patientFull from "../../__fixtures__/firstline/patient-full.json";
import encounterFixture from "../../__fixtures__/firstline/encounter.json";
import observationsFixture from "../../__fixtures__/firstline/observations.json";
import mission from "../../__fixtures__/firstline/mission.json";
import type { PatientExportData } from "../patientBundle";
import type { EncounterRowInput } from "../../mappers/encounter";
import type { ObservationRowInput } from "../../mappers/observation";
import { rxLineId } from "../../ids";

export const FIXTURE_SERVER = "https://emr.example.org";
export const FIXTURE_NOW = new Date("2026-12-13T09:00:00.000Z");
export const FIXTURE_CTX = { serverUrl: FIXTURE_SERVER, now: () => FIXTURE_NOW };

const P = patientFull.id;
const at = (day: string) => `2026-${day}T10:00:00.000Z`;

const item = (
  id: string,
  kind: PatientExportData["listItems"][number]["kind"],
  text: string,
  extra: Partial<PatientExportData["listItems"][number]> = {},
): PatientExportData["listItems"][number] => ({
  id,
  patientId: P,
  kind,
  text,
  codeSystem: null,
  code: null,
  codeDisplay: null,
  status: "active",
  startDate: null,
  endDate: null,
  reaction: null,
  severity: null,
  doseText: null,
  relation: null,
  note: null,
  recordedByName: "Huda Yasin",
  createdAt: at("11-20"),
  updatedAt: at("11-21"),
  ...extra,
});

/** Telegram values on the fixture row; none may appear in any output. */
export const TELEGRAM_VALUES = [patientFull.telegramChatId, patientFull.telegramAccessHash];

/** The in-person pre-op visit (fixture), a video visit at a mission, and a removed visit. */
export const VISIT_ID = encounterFixture.id;
export const VIDEO_VISIT_ID = "7c1e9a52-3f0b-4d6e-8a21-5b9c0d4e7f32";
export const REMOVED_VISIT_ID = "7c1e9a52-3f0b-4d6e-8a21-5b9c0d4e7f33";

const visits: EncounterRowInput[] = [
  encounterFixture as EncounterRowInput,
  {
    id: VIDEO_VISIT_ID,
    patientId: P,
    class: "VR",
    status: "finished",
    startAt: at("12-10"),
    endAt: "2026-12-10T10:20:00.000Z",
    reasonText: "Follow-up call",
    missionId: mission.id,
    recordedByName: "Dr Omar Nasser",
    updatedAt: at("12-10"),
  },
  {
    id: REMOVED_VISIT_ID,
    patientId: P,
    class: "AMB",
    status: "entered_in_error",
    startAt: at("12-01"),
    endAt: null,
    reasonText: null,
    missionId: null,
    recordedByName: "Huda Yasin",
    updatedAt: at("12-02"),
  },
];

export const DRAFT_NOTE_ID = "6a3b1f0e-1d7e-4b8f-9c2a-0d1e2f3a4b5c";
export const DRAFT_NOTE_TEXT = "Draft: discuss implant size before listing.";

export const chartFixture: PatientExportData = {
  patient: {
    ...patientFull,
    mrn: 123,
    chiefComplaint: "Left leg pain after a fall",
    smokeCount: "10 a day for 5 years",
    drinkCount: "None",
    otherDrugs: "",
  },
  listItems: [
    item("11111111-0000-4000-8000-000000000001", "problem", "Type 2 diabetes", {
      codeSystem: "http://hl7.org/fhir/sid/icd-10-cm",
      code: "E11.9",
      codeDisplay: "Type 2 diabetes mellitus without complications",
      startDate: "2019-03-01",
      note: "Diet controlled.",
    }),
    item("11111111-0000-4000-8000-000000000002", "problem", "Asthma as a child", {
      status: "inactive",
      startDate: "1995-01-01",
      endDate: "2005-06-30",
    }),
    item("11111111-0000-4000-8000-000000000003", "problem", "Hypertension (typed on the wrong chart)", {
      status: "entered_in_error",
      endDate: "2026-11-30",
    }),
    item("22222222-0000-4000-8000-000000000001", "allergy", "Penicillin", {
      reaction: "Hives",
      severity: "moderate",
    }),
    item("22222222-0000-4000-8000-000000000002", "allergy", "No known allergies", {
      codeSystem: "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips",
      code: "no-known-allergies",
      codeDisplay: "No known allergies",
      status: "inactive",
      endDate: "2026-11-25",
    }),
    item("22222222-0000-4000-8000-000000000003", "allergy", "Latex", {
      status: "entered_in_error",
      severity: "severe",
    }),
    item("33333333-0000-4000-8000-000000000001", "medication", "Metformin 500 mg", {
      codeSystem: "http://www.nlm.nih.gov/research/umls/rxnorm",
      code: "861007",
      codeDisplay: "metformin hydrochloride 500 MG Oral Tablet",
      doseText: "1 tablet twice a day",
      startDate: "2019-03-15",
    }),
    item("33333333-0000-4000-8000-000000000002", "medication", "Ibuprofen", {
      status: "inactive",
      endDate: "2026-10-01",
    }),
    item("33333333-0000-4000-8000-000000000003", "medication", "Warfarin", {
      status: "entered_in_error",
    }),
    item("44444444-0000-4000-8000-000000000001", "surgery", "Appendectomy", {
      startDate: "2010-07-04",
    }),
    item("44444444-0000-4000-8000-000000000002", "surgery", "Knee arthroscopy", {
      status: "entered_in_error",
    }),
    item("55555555-0000-4000-8000-000000000001", "family_history", "Breast cancer", {
      relation: "Mother",
    }),
    item("55555555-0000-4000-8000-000000000002", "family_history", "Heart disease", {
      relation: null,
      status: "entered_in_error",
    }),
  ],
  notes: [
    {
      id: "77777777-0000-4000-8000-000000000001",
      patientId: P,
      encounterId: VISIT_ID,
      noteType: "subjective",
      date: at("12-09"),
      authorName: "Dr Omar Nasser",
      attendingPhysicianName: "Dr Omar Nasser",
      draft: false,
      updatedAt: at("12-09"),
      content: {
        subjective: "Pain 7/10 on weight bearing.",
        objective: "Swelling over the left tibia, skin intact.",
        assessment: "Closed tibia fracture.",
        plan: "Intramedullary nailing.",
        icd10Codes: [{ code: "S82.202A", description: "Unspecified fracture of shaft of left tibia" }],
      },
    },
    {
      id: "77777777-0000-4000-8000-000000000002",
      patientId: P,
      noteType: "procedure",
      date: at("12-10"),
      authorName: "Dr Youssef Amari",
      attendingPhysicianName: "Dr Omar Nasser",
      draft: false,
      updatedAt: at("12-10"),
      content: {
        attendingPhysician: "Dr Omar Nasser",
        procedureName: "Intramedullary nailing, left tibia",
        diagnosis: "Closed fracture of the left tibia",
        notes: "Uncomplicated.",
        plan: "Partial weight bearing.",
      },
    },
    {
      id: "77777777-0000-4000-8000-000000000003",
      patientId: P,
      noteType: "triage",
      date: at("12-01"),
      authorName: "Huda Yasin",
      attendingPhysicianName: null,
      draft: false,
      updatedAt: at("12-01"),
      content: { triageDetails: "Fell from a ladder. Needs ortho review." },
    },
    {
      id: "77777777-0000-4000-8000-000000000004",
      patientId: P,
      noteType: "blank",
      date: at("12-11"),
      authorName: "Dr Omar Nasser",
      attendingPhysicianName: null,
      draft: false,
      updatedAt: at("12-11"),
      content: { noteField: "Сьогодні пацієнтка почувається краще." },
    },
    {
      id: "77777777-0000-4000-8000-000000000005",
      patientId: P,
      noteType: "patient_call",
      date: at("12-12"),
      authorName: "Dr Omar Nasser",
      attendingPhysicianName: null,
      draft: false,
      updatedAt: at("12-12"),
      content: {
        videoCallSessionId: "88888888-0000-4000-8000-000000000001",
        callStartedAt: "2026-12-12T09:30:00.000Z",
        durationSeconds: 245,
        mode: "post_call",
        doctorLocale: "en-US",
        patientLocale: "ar-JO",
        languageSupported: true,
        engine: "whisper-small-q5",
        droppedFrames: 0,
        segments: [
          { speaker: "patient", text: "رجلي أفضل اليوم", startMs: 4200, endMs: 6100 },
          { speaker: "doctor", text: "Good. Any fever?", startMs: 1000, endMs: 2500 },
        ],
      },
    },
    {
      id: DRAFT_NOTE_ID,
      patientId: P,
      noteType: "blank",
      date: at("12-12"),
      authorName: "Dr James Carter",
      attendingPhysicianName: null,
      draft: true,
      updatedAt: at("12-12"),
      content: { noteField: DRAFT_NOTE_TEXT },
    },
  ],
  careTeam: [
    {
      firstName: "Omar",
      lastName: "Nasser",
      role: "surgeon",
      isLead: true,
      assignedAt: at("12-02"),
      updatedAt: at("12-02"),
    },
    {
      firstName: "Huda",
      lastName: "Yasin",
      role: "triage",
      isLead: false,
      assignedAt: at("12-01"),
      updatedAt: at("12-03"),
    },
  ],
  medOrders: [
    {
      id: "99999999-0000-4000-8000-000000000001",
      patientId: P,
      prescribingDr: "Dr Omar Nasser",
      orderDate: at("12-10"),
      updatedAt: at("12-10"),
      medications: [
        {
          id: "a1a1a1a1-0000-4000-8000-000000000001",
          diagnosis: "Post-op pain",
          medication: "Paracetamol",
          dosage: "1 g",
          frequency: "Every 6 hours",
          quantity: "40",
        },
        {
          _id: "1",
          diagnosis: "DVT prophylaxis",
          medication: "Enoxaparin",
          dosage: "40 mg",
          frequency: "Once daily",
          quantity: "two boxes",
        },
      ],
    },
  ],
  prescriptions: [
    {
      id: "bbbbbbbb-0000-4000-8000-000000000001",
      patientId: P,
      rxOrderId: "RX-0B6F6",
      prescribingDr: "Dr Omar Nasser",
      prescribedDate: at("12-11"),
      validTill: "2027-01-10T10:00:00.000Z",
      rxStatus: "partially filled",
      cancelledAt: null,
      updatedAt: at("12-11"),
      encounterId: VISIT_ID,
      prescriptions: [
        { diagnosis: "Post-op pain", medication: "Ibuprofen", dosage: "400 mg", frequency: "Every 8 hours" },
        { diagnosis: "Post-op pain", medication: "Tramadol", dosage: "50 mg", frequency: "As needed" },
      ],
      // The rows written from the JSON (rxLineId ids); the second order has none (JSON read).
      items: [
        {
          id: rxLineId("bbbbbbbb-0000-4000-8000-000000000001", 0),
          rxOrderId: "bbbbbbbb-0000-4000-8000-000000000001",
          position: 0,
          medicationText: "Ibuprofen",
          dosage: "400 mg",
          frequency: "Every 8 hours",
          diagnosisText: "Post-op pain",
        },
        {
          id: rxLineId("bbbbbbbb-0000-4000-8000-000000000001", 1),
          rxOrderId: "bbbbbbbb-0000-4000-8000-000000000001",
          position: 1,
          medicationText: "Tramadol",
          dosage: "50 mg",
          frequency: "As needed",
          diagnosisText: "Post-op pain",
        },
      ],
    },
    {
      id: "bbbbbbbb-0000-4000-8000-000000000002",
      patientId: P,
      rxOrderId: "RX-0B6F1",
      prescribingDr: "Dr James Carter",
      prescribedDate: at("12-01"),
      validTill: at("12-31"),
      rxStatus: "not reviewed",
      cancelledAt: at("12-02"),
      updatedAt: at("12-02"),
      prescriptions: [
        { diagnosis: "Pain", medication: "Codeine", dosage: "30 mg", frequency: "As needed" },
      ],
    },
  ],
  encounters: visits,
  observations: observationsFixture as ObservationRowInput[],
  locations: [mission],
};
