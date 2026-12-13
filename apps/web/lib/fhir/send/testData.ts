// lib/fhir/send/testData.ts
// Made-up patients for the send tests (never imported by app code).

import { randomUUID } from "node:crypto";
import type { ListItemRowInput } from "../mappers/common";
import type { MedOrderInput } from "../mappers/medOrder";
import type { NoteRowInput } from "../mappers/note";
import type { SendPatientData, SendPatientRow } from "./plan";

export const T0 = new Date("2026-12-01T09:00:00.000Z");

export function patientRow(over: Partial<SendPatientRow> = {}): SendPatientRow {
  return {
    id: randomUUID(),
    firstName: "Layla",
    lastName: "Testperson",
    gender: "Female",
    dob: new Date("1990-05-15T00:00:00.000Z"),
    phone: { countryCode: "+1", phoneNumber: "5550100" },
    email: null,
    city: "Sampletown",
    country: "Exampleland",
    language: "English",
    mrn: 123,
    diagnosis: null,
    icd10: null,
    chiefComplaint: null,
    smokeCount: null,
    drinkCount: null,
    otherDrugs: null,
    createdAt: T0,
    updatedAt: T0,
    ...over,
  };
}

let seq = 0;
export function item(
  patientId: string,
  kind: ListItemRowInput["kind"],
  text: string,
  over: Partial<ListItemRowInput> = {},
): ListItemRowInput {
  seq++;
  const created = new Date(T0.getTime() + seq * 1000);
  return {
    id: randomUUID(),
    patientId,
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
    recordedByName: "Dr Example",
    createdAt: created,
    updatedAt: created,
    ...over,
  };
}

export function order(patientId: string, lines: MedOrderInput["medications"], over: Partial<MedOrderInput> = {}): MedOrderInput {
  return {
    id: randomUUID(),
    patientId,
    prescribingDr: "Dr Example",
    orderDate: T0,
    medications: lines,
    updatedAt: T0,
    ...over,
  };
}

export function note(patientId: string, over: Partial<NoteRowInput> = {}): NoteRowInput {
  return {
    id: randomUUID(),
    patientId,
    noteType: "subjective",
    date: T0,
    authorName: "Dr Example",
    content: { subjective: "Made-up text", objective: "", assessment: "", plan: "" },
    draft: false,
    updatedAt: T0,
    ...over,
  } as NoteRowInput;
}

export function patientData(over: Partial<SendPatientData> = {}, patientOver: Partial<SendPatientRow> = {}): SendPatientData {
  const patient = patientRow(patientOver);
  return {
    patient,
    listItems: [],
    medOrders: [],
    notes: [],
    prescriptionIds: [],
    careTeamCount: 0,
    ...over,
  };
}
