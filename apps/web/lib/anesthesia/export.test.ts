// The anesthesia record in a patient's export (export.ts): full keeps everything, anonymous
// leaves out who.
import { describe, expect, test } from "bun:test";
import type { CaseRecordResponse } from "@firstline/shared/anesthesia";
import { serializeAnesthesia } from "./export";

const entry = {
  id: "e1",
  caseId: "c1",
  patientId: "p1",
  happenedAt: "2026-12-10T08:10:00.000Z",
  enteredAt: "2026-12-10T08:11:00.000Z",
  receivedAt: "2026-12-10T08:12:00.000Z",
  updatedAt: "2026-12-10T08:12:00.000Z",
  authorId: "u1",
  authorName: "Dr Made-up Author",
  deviceId: "device-made-up",
  uploadedById: "u2",
  status: "entered_in_error",
  struckAt: "2026-12-10T08:20:00.000Z",
  struckById: "u3",
  struckByName: "Dr Made-up Striker",
  replaces: null,
  addendum: false,
};

const record = {
  case: {
    id: "c1",
    patientId: "p1",
    operation: "Made-up operation",
    hospital: "Made-up Hospital",
    chartingUserId: "u1",
    chartingUserName: "Dr Made-up Author",
    chartingDeviceId: "device-made-up",
    createdById: "u1",
    createdByName: "Dr Made-up Author",
    deviceId: "device-made-up",
    signedById: "u1",
    signedByName: "Dr Made-up Author",
    signedAt: "2026-12-10T10:00:00.000Z",
    status: "signed",
  },
  staff: [{ id: "s1", name: "Dr Made-up Surgeon", role: "surgeon" }],
  events: [
    { ...entry, kind: "note", detail: "Made-up note" },
    { ...entry, id: "e2", kind: "charting_handover", detail: "Dr Made-up Author handed charting to Dr Made-up Other" },
  ],
  doses: [{ ...entry, drug: "Made-up drug", dose: 2, unit: "mg", calledOutBy: "Dr Made-up Surgeon" }],
  fluids: [{ ...entry, kind: "urine", volumeMl: 100 }],
  readings: [{ ...entry, pulse: 70 }],
  checklists: [{ ...entry, pause: "checklist_1", answers: {} }],
  controlledDrugs: [{ ...entry, drug: "Made-up opioid", witnessUserId: "u4", witnessName: "Nurse Made-up Witness" }],
  assessments: [{ ...entry, asaClass: 2 }],
} as unknown as CaseRecordResponse;

describe("the anesthesia record in an export", () => {
  test("full keeps every row as stored", () => {
    expect(serializeAnesthesia([record], "full")).toEqual([record]);
  });

  test("no cases: an empty list, never null", () => {
    expect(serializeAnesthesia(null, "full")).toEqual([]);
    expect(serializeAnesthesia(undefined, "anon")).toEqual([]);
  });

  test("anonymous leaves out people, accounts, devices and the hospital", () => {
    const [anon] = serializeAnesthesia([record], "anon");
    const text = JSON.stringify(anon);
    for (const gone of ["Made-up Author", "Made-up Other", "Made-up Striker", "Made-up Surgeon", "Made-up Witness", "Made-up Hospital", "device-made-up"]) {
      expect(text).not.toContain(gone);
    }
    for (const id of ['"u1"', '"u2"', '"u3"', '"u4"']) expect(text).not.toContain(id);
    expect(anon.staff).toEqual([]);
  });

  test("anonymous keeps what was done, when, and that an entry was struck", () => {
    const [anon] = serializeAnesthesia([record], "anon");
    expect(anon.case).toMatchObject({ operation: "Made-up operation", status: "signed", signedAt: "2026-12-10T10:00:00.000Z" });
    expect(anon.doses[0]).toMatchObject({
      drug: "Made-up drug",
      dose: 2,
      unit: "mg",
      happenedAt: entry.happenedAt,
      status: "entered_in_error",
      struckAt: entry.struckAt,
    });
    expect(anon.events[0].detail).toBe("Made-up note");
    expect(anon.events[1]).toMatchObject({ kind: "charting_handover", detail: null, happenedAt: entry.happenedAt });
    expect(anon.readings[0].pulse).toBe(70);
  });

  test("the rows given are not changed", () => {
    const before = JSON.stringify(record);
    serializeAnesthesia([record], "anon");
    expect(JSON.stringify(record)).toBe(before);
  });
});
