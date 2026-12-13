import { describe, expect, test } from "bun:test";
import * as problem from "./problem";
import * as allergy from "./allergy";
import * as medication from "./medication";
import * as surgery from "./surgery";
import * as familyHistory from "./familyHistory";
import * as listItem from "./listItem";
import * as patientConditions from "./patientConditions";
import * as socialHistory from "./socialHistory";
import * as note from "./note";
import * as careTeam from "./careTeam";
import * as medOrder from "./medOrder";
import * as prescription from "./prescription";
import type { ListItemRowInput } from "./common";
import { fhirDay } from "./common";
import { patientFieldId, rxLineId, derivedUuid } from "../ids";
import { renderNoteText, TRANSCRIPT_NOTICE } from "../notes/renderText";

const ctx = { serverUrl: "https://emr.example.org/", now: () => new Date("2026-12-13T09:00:00Z") };
const PID = "0b6f8d2e-6a4c-4c3e-9a51-2f7d1c9e4a10";

const row = (kind: ListItemRowInput["kind"], extra: Partial<ListItemRowInput> = {}): ListItemRowInput => ({
  id: "11111111-0000-4000-8000-000000000001",
  patientId: PID,
  kind,
  text: "Text as typed",
  status: "active",
  createdAt: new Date("2026-11-20T10:00:00Z"),
  updatedAt: "2026-11-21T10:00:00.000Z",
  ...extra,
});

describe("problem → Condition", () => {
  test("active, coded, dated", () => {
    const c = problem.toFhir(
      row("problem", {
        codeSystem: "http://hl7.org/fhir/sid/icd-10-cm",
        code: "E11.9",
        codeDisplay: "Type 2 diabetes",
        startDate: "2019-03-01",
        note: " Diet controlled. ",
        recordedByName: "Huda Yasin",
      }),
      ctx,
    );
    expect(c).toEqual({
      resourceType: "Condition",
      id: "11111111-0000-4000-8000-000000000001",
      meta: { source: "https://emr.example.org", lastUpdated: "2026-11-21T10:00:00.000Z" },
      category: [
        {
          coding: [
            {
              system: "http://terminology.hl7.org/CodeSystem/condition-category",
              code: "problem-list-item",
              display: "Problem List Item",
            },
          ],
        },
      ],
      code: {
        coding: [{ system: "http://hl7.org/fhir/sid/icd-10-cm", code: "E11.9", display: "Type 2 diabetes" }],
        text: "Text as typed",
      },
      subject: { reference: `Patient/${PID}` },
      clinicalStatus: {
        coding: [
          { system: "http://terminology.hl7.org/CodeSystem/condition-clinical", code: "active", display: "Active" },
        ],
      },
      onsetDateTime: "2019-03-01",
      recordedDate: "2026-11-20T10:00:00.000Z",
      recorder: { display: "Huda Yasin" },
      note: [{ text: "Diet controlled." }],
    });
  });

  test("inactive → resolved with abatement; entered_in_error keeps that status, no clinicalStatus", () => {
    const resolved = problem.toFhir(row("problem", { status: "inactive", endDate: "2020-01-31" }), ctx);
    expect(resolved.clinicalStatus?.coding?.[0].code).toBe("resolved");
    expect(resolved.abatementDateTime).toBe("2020-01-31");
    expect(resolved.verificationStatus).toBeUndefined();

    const wrong = problem.toFhir(row("problem", { status: "entered_in_error", endDate: "2020-01-31" }), ctx);
    expect(wrong.verificationStatus?.coding?.[0]).toEqual({
      system: "http://terminology.hl7.org/CodeSystem/condition-ver-status",
      code: "entered-in-error",
      display: "Entered in Error",
    });
    expect(wrong.clinicalStatus).toBeUndefined();
    expect(wrong.abatementDateTime).toBeUndefined();

    // An end date on an active row (shouldn't exist) doesn't make an abated active Condition.
    expect(problem.toFhir(row("problem", { endDate: "2020-01-31" }), ctx).abatementDateTime).toBeUndefined();
    expect(() => problem.toFhir(row("allergy"), ctx)).toThrow();
  });
});

describe("allergy → AllergyIntolerance", () => {
  test("reaction and severity", () => {
    const a = allergy.toFhir(row("allergy", { reaction: "Hives", severity: "moderate" }), ctx);
    expect(a.patient).toEqual({ reference: `Patient/${PID}` });
    expect(a.reaction).toEqual([{ manifestation: [{ text: "Hives" }], severity: "moderate" }]);
    expect(a.clinicalStatus?.coding?.[0].code).toBe("active");
    expect(a.note).toBeUndefined();
  });

  test("no known allergies: HL7 IPS code first, SNOMED 716186003 second", () => {
    const a = allergy.toFhir(
      row("allergy", {
        text: "No known allergies",
        codeSystem: "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips",
        code: "no-known-allergies",
        codeDisplay: "No known allergies",
      }),
      ctx,
    );
    expect(a.code).toEqual({
      coding: [
        {
          system: "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips",
          code: "no-known-allergies",
          display: "No known allergies",
        },
        { system: "http://snomed.info/sct", code: "716186003", display: "No known allergy" },
      ],
      text: "No known allergies",
    });
    // Other coded allergies get no SNOMED coding.
    const coded = allergy.toFhir(row("allergy", { codeSystem: "http://snomed.info/sct", code: "91936005" }), ctx);
    expect(coded.code?.coding?.length).toBe(1);
  });

  test("entered_in_error, severity without reaction, stop date", () => {
    const a = allergy.toFhir(row("allergy", { status: "entered_in_error", severity: "severe" }), ctx);
    expect(a.verificationStatus?.coding?.[0].code).toBe("entered-in-error");
    expect(a.clinicalStatus).toBeUndefined();
    expect(a.reaction).toBeUndefined();
    expect(a.note).toEqual([{ text: "Severity: severe" }]);
    const stopped = allergy.toFhir(row("allergy", { status: "inactive", endDate: "2025-01-02", note: "x" }), ctx);
    expect(stopped.clinicalStatus?.coding?.[0].code).toBe("inactive");
    expect(stopped.note).toEqual([{ text: "x" }, { text: "Inactive since 2025-01-02" }]);
    const odd = allergy.toFhir(row("allergy", { reaction: "Rash", severity: "very bad" }), ctx);
    expect(odd.reaction).toEqual([{ manifestation: [{ text: "Rash" }] }]);
    expect(odd.note).toEqual([{ text: "Severity: very bad" }]);
  });
});

describe("medication → MedicationRequest (reported)", () => {
  test("intent plan, reportedBoolean, statuses", () => {
    const m = medication.toFhir(
      row("medication", { doseText: "1 tablet twice a day", startDate: "2019-03-15", recordedByName: "Dr A" }),
      ctx,
    );
    expect(m).toMatchObject({
      status: "active",
      intent: "plan",
      reportedBoolean: true,
      medicationCodeableConcept: { text: "Text as typed" },
      subject: { reference: `Patient/${PID}` },
      authoredOn: "2026-11-20T10:00:00.000Z",
      requester: { display: "Dr A" },
      dosageInstruction: [{ text: "1 tablet twice a day", timing: { repeat: { boundsPeriod: { start: "2019-03-15" } } } }],
    });
    expect(medication.toFhir(row("medication", { status: "inactive" }), ctx).status).toBe("stopped");
    expect(medication.toFhir(row("medication", { status: "entered_in_error" }), ctx).status).toBe("entered-in-error");
    expect(medication.toFhir(row("medication"), ctx).dosageInstruction).toBeUndefined();
  });
});

describe("surgery → Procedure, family history → FamilyMemberHistory", () => {
  test("surgery", () => {
    const p = surgery.toFhir(row("surgery", { startDate: "2010-07-04", recordedByName: "Huda Yasin" }), ctx);
    expect(p).toMatchObject({ status: "completed", performedDateTime: "2010-07-04", recorder: { display: "Huda Yasin" } });
    expect(p.performer).toBeUndefined();
    expect(surgery.toFhir(row("surgery", { status: "inactive" }), ctx).status).toBe("completed");
    expect(surgery.toFhir(row("surgery", { status: "entered_in_error" }), ctx).status).toBe("entered-in-error");
  });

  test("family history", () => {
    const f = familyHistory.toFhir(row("family_history", { relation: "Mother" }), ctx);
    expect(f).toMatchObject({
      status: "completed",
      patient: { reference: `Patient/${PID}` },
      relationship: { text: "Mother" },
      condition: [{ code: { text: "Text as typed" } }],
      date: "2026-11-20T10:00:00.000Z",
    });
    expect(familyHistory.toFhir(row("family_history"), ctx).relationship).toEqual({ text: "unknown" });
    expect(familyHistory.toFhir(row("family_history", { status: "entered_in_error" }), ctx).status).toBe(
      "entered-in-error",
    );
  });

  test("listItem dispatches by kind", () => {
    for (const [kind, type] of Object.entries(listItem.LIST_ITEM_RESOURCE_TYPE)) {
      expect(listItem.toFhir(row(kind as ListItemRowInput["kind"]), ctx).resourceType).toBe(type);
    }
  });
});

describe("patient row → Conditions and Observations", () => {
  const patient = {
    id: PID,
    diagnosis: " Closed fracture of the left tibia ",
    icd10: "S82.202A; S82.202A, M25.561",
    chiefComplaint: "Leg pain",
    smokeCount: "10 a day",
    drinkCount: " ",
    otherDrugs: "Cannabis, weekly",
    updatedAt: "2026-12-10T08:15:00.000Z",
  };

  test("diagnosis coded ICD-10-CM; chief complaint as health concern; stable ids", () => {
    const [dx, cc] = patientConditions.toFhir(patient, ctx);
    expect(dx.id).toBe(patientFieldId(PID, "primary-diagnosis"));
    expect(dx.code).toEqual({
      coding: [
        { system: "http://hl7.org/fhir/sid/icd-10-cm", code: "S82.202A" },
        { system: "http://hl7.org/fhir/sid/icd-10-cm", code: "M25.561" },
      ],
      text: "Closed fracture of the left tibia",
    });
    expect(dx.category?.[0].coding?.[0].code).toBe("problem-list-item");
    expect(cc.id).toBe(patientFieldId(PID, "chief-complaint"));
    expect(cc.category?.[0].coding?.[0]).toEqual({
      system: "http://hl7.org/fhir/us/core/CodeSystem/condition-category",
      code: "health-concern",
      display: "Health Concern",
    });
    expect(patientConditions.toFhir({ id: PID }, ctx)).toEqual([]);
    expect(patientConditions.diagnosisToFhir({ id: PID, icd10: "A00" }, ctx)?.code).toEqual({
      coding: [{ system: "http://hl7.org/fhir/sid/icd-10-cm", code: "A00" }],
    });
    expect(patientConditions.splitIcd10(" QA0.0101 ,\nB01 ")).toEqual(["QA0.0101", "B01"]);
  });

  test("social history: text values, empty fields left out", () => {
    const obs = socialHistory.toFhir(patient, ctx);
    expect(obs.map((o) => [o.code.text, o.valueString])).toEqual([
      ["Smoking", "10 a day"],
      ["Other drug use", "Cannabis, weekly"],
    ]);
    expect(obs[0]).toMatchObject({
      id: patientFieldId(PID, "smoking"),
      status: "final",
      category: [{ coding: [{ code: "social-history" }] }],
      subject: { reference: `Patient/${PID}` },
    });
    expect(obs[0].code.coding).toBeUndefined();
  });
});

describe("note → DocumentReference", () => {
  const base = {
    id: "77777777-0000-4000-8000-000000000001",
    patientId: PID,
    noteType: "triage",
    date: new Date("2026-12-01T10:00:00Z"),
    authorName: "Huda Yasin",
    attendingPhysicianName: null,
    content: { triageDetails: "Needs ortho review. مراجعة" },
    draft: false,
    updatedAt: new Date("2026-12-02T10:00:00Z"),
  };

  test("finished note: text/plain attachment holding renderNoteText", () => {
    const d = note.toFhir(base, ctx)!;
    expect(d).toMatchObject({
      resourceType: "DocumentReference",
      id: base.id,
      status: "current",
      docStatus: "final",
      type: { text: "Triage note" },
      category: [{ text: "Clinical note" }],
      subject: { reference: `Patient/${PID}` },
      date: "2026-12-01T10:00:00.000Z",
      author: [{ display: "Huda Yasin" }],
    });
    const att = d.content[0].attachment;
    expect(att.contentType).toBe("text/plain");
    const text = Buffer.from(att.data!, "base64").toString("utf8");
    expect(text).toBe(renderNoteText(base));
    expect(att.size).toBe(Buffer.byteLength(text, "utf8"));
    expect(att.title).toBe("Triage note 2026-12-01");
  });

  test("drafts are not exported", () => {
    expect(note.toFhir({ ...base, draft: true }, ctx)).toBeNull();
  });

  test("call transcripts are labelled as unreviewed machine transcripts", () => {
    const d = note.toFhir({ ...base, noteType: "patient_call", content: null }, ctx)!;
    expect(d.type?.text).toBe("Patient call transcript (machine transcript, not reviewed)");
    expect(d.category?.[0].text).toBe(note.TRANSCRIPT_CATEGORY_TEXT);
    expect(d.description).toBe(TRANSCRIPT_NOTICE);
    expect(Buffer.from(d.content[0].attachment.data!, "base64").toString("utf8")).toContain(TRANSCRIPT_NOTICE);
  });
});

describe("care team → CareTeam", () => {
  test("names and roles as text; no member → null", () => {
    const t = careTeam.toFhir(
      {
        patientId: PID,
        members: [
          { firstName: "Omar", lastName: "Nasser", role: "surgeon", isLead: true, assignedAt: "2026-12-02T10:00:00Z", updatedAt: "2026-12-02T10:00:00Z" },
          { firstName: "Huda", lastName: " ", role: "triage", updatedAt: "2026-12-05T10:00:00Z" },
        ],
      },
      ctx,
    )!;
    expect(t).toEqual({
      resourceType: "CareTeam",
      id: patientFieldId(PID, "care-team"),
      meta: { source: "https://emr.example.org", lastUpdated: "2026-12-05T10:00:00.000Z" },
      status: "active",
      name: "Care team",
      subject: { reference: `Patient/${PID}` },
      participant: [
        { role: [{ text: "Surgeon" }, { text: "Lead" }], member: { display: "Omar Nasser" }, period: { start: "2026-12-02T10:00:00.000Z" } },
        { role: [{ text: "Triage" }], member: { display: "Huda" } },
      ],
    });
    expect(careTeam.toFhir({ patientId: PID, members: [] }, ctx)).toBeNull();
    expect(careTeam.roleText("something-new")).toBe("something-new");
  });
});

describe("medicine orders and prescriptions", () => {
  const order = {
    id: "99999999-0000-4000-8000-000000000001",
    patientId: PID,
    prescribingDr: "Dr Omar Nasser",
    orderDate: new Date("2026-12-10T10:00:00Z"),
    updatedAt: new Date("2026-12-10T10:00:00Z"),
    medications: [
      { id: "A1A1A1A1-0000-4000-8000-000000000001", diagnosis: "Pain", medication: "Paracetamol", dosage: "1 g", frequency: "Every 6 hours", quantity: "40" },
      { _id: "1", diagnosis: "", medication: "Enoxaparin", dosage: "40 mg", frequency: "", quantity: "two boxes" },
      { _id: "a1a1a1a1-0000-4000-8000-000000000001", medication: "", dosage: "", frequency: "", quantity: "" },
    ],
  };

  test("one MedicationRequest per line; ids from the line or derived", () => {
    const [a, b, c] = medOrder.toFhir(order, ctx);
    expect(a).toEqual({
      resourceType: "MedicationRequest",
      id: "a1a1a1a1-0000-4000-8000-000000000001",
      meta: { source: "https://emr.example.org", lastUpdated: "2026-12-10T10:00:00.000Z" },
      groupIdentifier: { system: "https://emr.example.org/ns/med-order", value: order.id },
      status: "active",
      intent: "order",
      category: [
        { coding: [{ system: "http://terminology.hl7.org/CodeSystem/medicationrequest-category", code: "outpatient", display: "Outpatient" }] },
      ],
      medicationCodeableConcept: { text: "Paracetamol" },
      subject: { reference: `Patient/${PID}` },
      authoredOn: "2026-12-10T10:00:00.000Z",
      requester: { display: "Dr Omar Nasser" },
      reasonCode: [{ text: "Pain" }],
      dosageInstruction: [{ text: "1 g, Every 6 hours" }],
      dispenseRequest: { quantity: { value: 40 } },
    });
    expect(b.id).toBe(derivedUuid(`${order.id}:line:1`));
    expect(b.dosageInstruction).toEqual([{ text: "40 mg, quantity two boxes" }]);
    expect(b.dispenseRequest).toBeUndefined();
    expect(b.reasonCode).toBeUndefined();
    // A repeated line id within the order falls back to the derived id.
    expect(c.id).toBe(derivedUuid(`${order.id}:line:2`));
    expect(c.medicationCodeableConcept).toEqual({ text: medOrder.UNNAMED_MEDICINE });
    expect(medOrder.toFhir({ ...order, medications: null }, ctx)).toEqual([]);
  });

  test("prescription lines: rxLineId, community, validity, statuses", () => {
    const rx = {
      id: "bbbbbbbb-0000-4000-8000-000000000001",
      patientId: PID,
      rxOrderId: "RX-1",
      prescribingDr: "Dr Omar Nasser",
      prescribedDate: new Date("2026-12-11T10:00:00Z"),
      validTill: new Date("2027-01-10T10:00:00Z"),
      rxStatus: "partially filled",
      cancelledAt: null,
      updatedAt: new Date("2026-12-11T10:00:00Z"),
      prescriptions: [
        { diagnosis: "Pain", medication: "Ibuprofen", dosage: "400 mg", frequency: "Every 8 hours" },
        { diagnosis: "Pain", medication: "Tramadol", dosage: "50 mg", frequency: "As needed" },
      ],
    };
    const lines = prescription.toFhir(rx, ctx);
    expect(lines.map((l) => l.id)).toEqual([rxLineId(rx.id, 0), rxLineId(rx.id, 1)]);
    expect(lines[0]).toMatchObject({
      status: "active",
      intent: "order",
      category: [{ coding: [{ code: "community" }] }],
      groupIdentifier: { system: "https://emr.example.org/ns/rx-order", value: "RX-1" },
      dispenseRequest: { validityPeriod: { start: "2026-12-11T10:00:00.000Z", end: "2027-01-10T10:00:00.000Z" } },
    });
    expect(prescription.prescriptionStatus({ rxStatus: "completed" })).toBe("completed");
    expect(prescription.prescriptionStatus({ rxStatus: "completed", cancelledAt: new Date() })).toBe("cancelled");
    expect(prescription.prescriptionStatus({ rxStatus: "declined" })).toBe("active");
  });
});

test("fhirDay accepts only real YYYY-MM-DD dates", () => {
  expect(fhirDay("2024-02-29")).toBe("2024-02-29");
  expect(fhirDay("2023-02-29")).toBeUndefined();
  expect(fhirDay("2024-02")).toBeUndefined();
  expect(fhirDay(null)).toBeUndefined();
});
