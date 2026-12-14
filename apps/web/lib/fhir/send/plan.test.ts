import { describe, expect, test } from "bun:test";
import type { AllergyIntolerance, Condition, MedicationRequest, Patient } from "../types";
import { getSupport } from "../support";
import { patientFieldId, PATIENT_FIELD } from "../ids";
import {
  adaptMedicationRequest,
  buildSendPlan,
  FULL_NAME_PREFIX,
  PLAN_REASONS,
  START_DATE_NOTE,
  REMOVED_NOTE,
  type FhirWrite,
  type MedicationWrite,
  type PlanStep,
} from "./plan";
import { patientReadiness, READINESS_REASONS } from "./readiness";
import { item, note, order, patientData, patientRow, T0 } from "./testData";
import type { ExternalLink } from "./types";

const ctx = { serverUrl: "https://firstline.example.org", now: () => new Date("2026-12-13T12:00:00.000Z") };

function link(localId: string, resourceType: string, over: Partial<ExternalLink> = {}): ExternalLink {
  return {
    resourceType,
    localId,
    externalId: `ext-${localId.slice(0, 8)}`,
    altId: null,
    version: "2026-12-02T00:00:00.000Z",
    lastSyncedAt: new Date("2026-12-02T00:00:00.000Z"),
    owned: true,
    pending: false,
    createdAt: new Date("2026-12-02T00:00:00.000Z"),
    ...over,
  };
}

const label = (s: PlanStep) =>
  s.via === "notes" || s.via === "refresh-vitals" ? s.via : s.via === "report" ? `report:${s.item.kind}:${s.item.outcome}` : `${s.via}:${s.kind}`;
const writes = (steps: PlanStep[]) => steps.filter((s): s is FhirWrite => s.via === "fhir");

describe("readiness", () => {
  test("ready patient", () => {
    expect(patientReadiness(patientRow())).toEqual({ ready: true, reasons: [] });
  });
  test("plain reasons an admin can act on", () => {
    const r = patientReadiness({ firstName: " ", lastName: "X", gender: null, dob: null });
    expect(r.ready).toBe(false);
    expect(r.reasons).toEqual([
      READINESS_REASONS.noFirstName,
      READINESS_REASONS.shortLastName,
      READINESS_REASONS.noGender,
      READINESS_REASONS.noDob,
    ]);
    expect(patientReadiness({ firstName: "A", lastName: null, gender: "Male", dob: T0 }).reasons).toEqual([
      READINESS_REASONS.noLastName,
    ]);
  });
  test("a not-ready patient plans nothing", () => {
    const plan = buildSendPlan(patientData({}, { dob: null }), [], ctx);
    expect(plan.ready).toBe(false);
    expect(plan.reasons).toEqual([READINESS_REASONS.noDob]);
    expect(plan.steps).toEqual([]);
  });
});

function summaryStep0(plan: ReturnType<typeof buildSendPlan>) {
  const st = plan.steps.find((s) => s.via === "summary");
  return st && st.via === "summary" ? st.summary : null;
}

const VISIT_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const RX_ID = "a1b2c3d4-0000-4000-8000-000000000002";

describe("send plan", () => {
  test("order: patient, conditions, allergies, medicines, orders, visits, vitals, prescriptions, surgeries, notes, labs, summary, not sent", () => {
    const p = patientRow({ diagnosis: "Made-up diagnosis", icd10: "S82.201A", smokeCount: "5 a day", chiefComplaint: "Knee pain" });
    const data = {
      ...patientData(),
      patient: p,
      listItems: [
        item(p.id, "family_history", "Made-up family item"),
        item(p.id, "surgery", "Made-up surgery"),
        item(p.id, "medication", "Made-up medicine"),
        item(p.id, "allergy", "Made-up allergy"),
        item(p.id, "problem", "Made-up problem"),
      ],
      medOrders: [order(p.id, [{ _id: "1", medication: "Made-up drug", dosage: "1 tab", frequency: "daily", quantity: "10" }])],
      notes: [note(p.id), note(p.id, { draft: true })],
      prescriptionIds: [RX_ID],
      careTeamCount: 2,
      encounters: [{ id: VISIT_ID, patientId: p.id, class: "AMB" as const, status: "finished" as const, startAt: "2026-12-02T09:00:00Z", reasonText: "Made-up visit" }],
      observations: [
        { id: "a1b2c3d4-0000-4000-8000-0000000000a1", patientId: p.id, encounterId: VISIT_ID, category: "vital_signs" as const, codeSystem: "http://loinc.org", code: "8867-4", text: "Pulse", valueNum: 70, unit: "/min", effectiveAt: "2026-12-02T09:05:00Z", status: "final" as const },
        { id: "a1b2c3d4-0000-4000-8000-0000000000a2", patientId: p.id, encounterId: VISIT_ID, category: "laboratory" as const, text: "HbA1c", valueNum: 5.4, unit: "%", effectiveAt: "2026-12-02T09:05:00Z", status: "final" as const },
      ],
      prescriptions: [{ id: RX_ID, patientId: p.id, encounterId: VISIT_ID, items: [{ id: "a1b2c3d4-0000-4000-8000-0000000000b1", position: 0, medicationText: "Made-up drug" }] }],
    };
    const plan = buildSendPlan(data, [], ctx);
    expect(plan.steps.map(label)).toEqual([
      "fhir:patient",
      "fhir:diagnosis",
      "fhir:problem",
      "fhir:allergy",
      "openemr-medication:medication",
      "fhir:med_order",
      "fhir:visit",
      "fhir:vital_sign",
      "refresh-vitals",
      "fhir:prescription",
      "surgery:surgery",
      "notes",
      "labs:lab_results",
      "summary:summary",
      "report:care_team:not_sent",
    ]);
    const notesStep = plan.steps.find((s) => s.via === "notes");
    expect(notesStep && notesStep.via === "notes" && notesStep.notes.length).toBe(1);
    const reasons = plan.steps.filter((s) => s.via === "report").map((s) => (s.via === "report" ? s.item.reason : ""));
    expect(reasons[0]).toBe(getSupport("care_team").reason!.split(/(?<=\.)\s+/)[0]);
    // The chief complaint, family history and smoking go in the summary document (Q17), with the
    // hash of its content; the chief complaint has no item of its own any more.
    expect(plan.steps.some((s) => s.via === "report" && s.item.kind === "chief_complaint")).toBe(false);
    expect(summaryStep0(plan)?.chiefComplaint).toBe("Knee pain");
    const summaryStep = plan.steps.find((s) => s.via === "summary");
    expect(summaryStep && summaryStep.via === "summary" && summaryStep.summary.familyHistory.map((l) => l.text)).toEqual(["Made-up family item"]);
    expect(summaryStep && summaryStep.via === "summary" && summaryStep.summary.socialHistory).toEqual([{ label: "Smoking", value: "5 a day" }]);
    for (const r of reasons) expect(r).not.toContain("Made-up");
  });

  test("Patient: official name, record number as type PT, phone with use mobile, no id or meta", () => {
    const p = patientRow();
    const [pw] = writes(buildSendPlan({ ...patientData(), patient: p }, [], ctx).steps);
    const patient = pw.resource as Patient;
    expect(patient.id).toBeUndefined();
    expect(patient.meta).toBeUndefined();
    expect(patient.name?.[0]).toMatchObject({ use: "official", family: "Testperson", given: ["Layla"] });
    expect(patient.identifier).toEqual([
      {
        use: "usual",
        type: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/v2-0203", code: "PT", display: "Patient external identifier" }] },
        system: "https://firstline.example.org/ns/mrn",
        value: "000123",
      },
    ]);
    expect(patient.telecom).toEqual([{ system: "phone", value: "+1 5550100", use: "mobile" }]);
  });

  test("titles over 255 characters are cut, with the full text in the note", () => {
    const p = patientRow();
    const long = "Made-up problem name ".repeat(20).trim(); // 419 characters
    const data = { ...patientData(), patient: p, listItems: [item(p.id, "problem", long, { startDate: "2020-01-02" })] };
    const plan = buildSendPlan(data, [], ctx);
    const c = writes(plan.steps)[1].resource as Condition;
    expect([...(c.code?.text ?? "")].length).toBeLessThanOrEqual(255);
    expect(long.startsWith(c.code!.text!)).toBe(true);
    expect(c.note).toEqual([{ text: `${FULL_NAME_PREFIX}${long}` }]);
    expect(plan.fills.cutTitles).toBe(1);
    expect(plan.notes.join(" ")).not.toContain("Made-up");
    // Coded: OpenEMR takes the coding display as the title, so it is cut too.
    const coded = item(p.id, "problem", "short", { code: "J45", codeSystem: "http://hl7.org/fhir/sid/icd-10-cm", codeDisplay: long, startDate: "2020-01-02" });
    const c2 = writes(buildSendPlan({ ...patientData(), patient: p, listItems: [coded] }, [], ctx).steps)[1].resource as Condition;
    expect([...(c2.code!.coding![0].display ?? "")].length).toBeLessThanOrEqual(255);
    expect(c2.note).toEqual([{ text: `${FULL_NAME_PREFIX}${long}` }]);
  });

  test("a medicine title over 255 goes through the medication list with the full text in comments", () => {
    const p = patientRow();
    const long = "Made-up medicine ".repeat(20).trim();
    const m = item(p.id, "medication", long, { doseText: "2 tabs", startDate: "2024-03-01" });
    const step = buildSendPlan({ ...patientData(), patient: p, listItems: [m] }, [], ctx).steps[1] as MedicationWrite;
    expect(step.via).toBe("openemr-medication");
    expect([...step.entry.title].length).toBeLessThanOrEqual(255);
    expect(step.entry.begdate).toBe("2024-03-01 00:00:00");
    expect(step.entry.comments).toBe(`Dose: 2 tabs\n${FULL_NAME_PREFIX}${long}`);
  });

  test("a problem without a start date gets the recorded date and a note", () => {
    const p = patientRow();
    const prob = item(p.id, "problem", "Made-up problem", { createdAt: new Date("2025-07-04T23:30:00.000Z"), note: "Own note" });
    const plan = buildSendPlan({ ...patientData(), patient: p, listItems: [prob] }, [], ctx);
    const c = writes(plan.steps)[1].resource as Condition;
    expect(c.onsetDateTime).toBe("2025-07-04");
    expect(c.note).toEqual([{ text: "Own note" }, { text: START_DATE_NOTE }]);
    expect(plan.fills.noStartDate).toBe(1);
    // A known start date is kept as it is, with no note.
    const dated = item(p.id, "problem", "Made-up problem", { startDate: "2019-02-03" });
    const c2 = writes(buildSendPlan({ ...patientData(), patient: p, listItems: [dated] }, [], ctx).steps)[1].resource as Condition;
    expect(c2.onsetDateTime).toBe("2019-02-03");
    expect(c2.note).toBeUndefined();
  });

  test("the patient-row diagnosis is a Condition with the patient's recorded date", () => {
    const p = patientRow({ diagnosis: null, icd10: "S82.201A", createdAt: new Date("2024-01-10T10:00:00.000Z") });
    const w = writes(buildSendPlan({ ...patientData(), patient: p }, [], ctx).steps)[1];
    expect(w.localId).toBe(patientFieldId(p.id, PATIENT_FIELD.primaryDiagnosis));
    const c = w.resource as Condition;
    expect(c.code?.text).toBe("S82.201A");
    expect(c.onsetDateTime).toBe("2024-01-10");
  });

  test("AllergyIntolerance: no onset; start date, reaction and severity in the note", () => {
    const p = patientRow();
    const a = item(p.id, "allergy", "Made-up allergen", { startDate: "2018-06-01", reaction: "Rash", severity: "moderate", note: "Own note" });
    const r = writes(buildSendPlan({ ...patientData(), patient: p, listItems: [a] }, [], ctx).steps)[1].resource as AllergyIntolerance;
    expect(r.onsetDateTime).toBeUndefined();
    expect(r.note).toEqual([{ text: "Own note" }, { text: "Started: 2018-06-01. Reaction: Rash. Severity: moderate" }]);
    // Severity the mapper already put in the note isn't repeated.
    const b = item(p.id, "allergy", "Made-up allergen", { reaction: "Rash", severity: "very bad" });
    const r2 = writes(buildSendPlan({ ...patientData(), patient: p, listItems: [b] }, [], ctx).steps)[1].resource as AllergyIntolerance;
    expect(r2.note).toEqual([{ text: "Severity: very bad" }, { text: "Reaction: Rash" }]);
  });

  test("medicine-order lines are MedicationRequest orders; a non-active one is updated after create", () => {
    const p = patientRow();
    const o = order(p.id, [{ _id: "1", medication: "Made-up drug", dosage: "1 tab", frequency: "daily", quantity: "10" }]);
    const w = writes(buildSendPlan({ ...patientData(), patient: p, medOrders: [o] }, [], ctx).steps)[1];
    const r = w.resource as MedicationRequest;
    expect(r).toMatchObject({ intent: "order", status: "active", dosageInstruction: [{ text: "1 tab, daily" }], dispenseRequest: { quantity: { value: 10 } } });
    expect(r.category?.[0].coding?.[0].code).toBe("outpatient");
    expect(r.subject?.reference).toBe(`Patient/${p.id}`);
    expect(w.statusAfterCreate).toBeUndefined();
    const stopped = adaptMedicationRequest({ ...r, status: "stopped" });
    expect(stopped.statusAfterCreate).toBe("stopped");
    expect(adaptMedicationRequest(r).statusAfterCreate).toBeUndefined();
  });

  test("entered-in-error: never sent is skipped, sent before goes as that status", () => {
    const p = patientRow();
    const neverSent = item(p.id, "problem", "Made-up problem A", { status: "entered_in_error" });
    const sentBefore = item(p.id, "problem", "Made-up problem B", { status: "entered_in_error", updatedAt: new Date("2026-12-05T00:00:00.000Z") });
    const allergySent = item(p.id, "allergy", "Made-up allergen", { status: "entered_in_error", updatedAt: new Date("2026-12-05T00:00:00.000Z") });
    const medSent = item(p.id, "medication", "Made-up medicine", { status: "entered_in_error", updatedAt: new Date("2026-12-05T00:00:00.000Z") });
    const links = [
      link(p.id, "Patient"),
      link(sentBefore.id, "Condition"),
      link(allergySent.id, "AllergyIntolerance"),
      link(medSent.id, "MedicationRequest"),
    ];
    const plan = buildSendPlan({ ...patientData(), patient: p, listItems: [neverSent, sentBefore, allergySent, medSent] }, links, ctx);
    const byId = new Map(plan.steps.map((s) => [s.via === "report" ? s.item.localId : s.via === "notes" ? "notes" : s.localId, s]));
    expect(byId.get(neverSent.id)).toEqual({ via: "report", item: { kind: "problem", localId: neverSent.id, outcome: "not_sent", reason: PLAN_REASONS.removedBeforeSent } });
    const cond = byId.get(sentBefore.id) as FhirWrite;
    expect(cond.action).toBe("update");
    expect((cond.resource as Condition).verificationStatus?.coding?.[0].code).toBe("entered-in-error");
    expect((cond.resource as Condition).clinicalStatus).toBeUndefined();
    const al = byId.get(allergySent.id) as FhirWrite;
    expect((al.resource as AllergyIntolerance).verificationStatus?.coding?.[0].code).toBe("entered-in-error");
    const med = byId.get(medSent.id) as MedicationWrite;
    expect(med.action).toBe("update");
    expect(med.entry.comments).toStartWith(REMOVED_NOTE);
    expect(med.entry.enddate).toBe("2026-12-05 00:00:00");
  });

  test("ownership: records from OpenEMR are left alone; unchanged rows aren't sent; pending ones recover", () => {
    const p = patientRow();
    const fromOpenEmr = item(p.id, "problem", "Made-up imported", { updatedAt: new Date("2026-12-09T00:00:00.000Z") });
    const unchanged = item(p.id, "problem", "Made-up unchanged");
    const edited = item(p.id, "allergy", "Made-up edited", { updatedAt: new Date("2026-12-03T00:00:00.000Z") });
    const interrupted = item(p.id, "allergy", "Made-up interrupted");
    const links = [
      link(p.id, "Patient", { owned: false }),
      link(fromOpenEmr.id, "Condition", { owned: false }),
      link(unchanged.id, "Condition"),
      link(edited.id, "AllergyIntolerance"),
      link(interrupted.id, "AllergyIntolerance", { pending: true, externalId: `pending:${interrupted.id}`, lastSyncedAt: null }),
    ];
    const plan = buildSendPlan({ ...patientData(), patient: p, listItems: [fromOpenEmr, unchanged, edited, interrupted] }, links, ctx);
    expect(plan.steps.map((s) => (s.via === "report" ? `${s.item.outcome}${s.item.reason ? "!" : ""}` : (s as FhirWrite).action))).toEqual([
      "unchanged!", // patient came from OpenEMR
      "unchanged!",
      "unchanged",
      "update",
      "recover",
    ]);
    expect(plan.steps[0].via === "report" && plan.steps[0].item.reason).toBe(PLAN_REASONS.fromOpenEmr);
  });

  test("titles under 2 characters are not sent", () => {
    const p = patientRow();
    const plan = buildSendPlan({ ...patientData(), patient: p, listItems: [item(p.id, "problem", "X"), item(p.id, "surgery", "Y")] }, [], ctx);
    expect(plan.steps.slice(1).map((s) => s.via === "report" && s.item.reason)).toEqual([PLAN_REASONS.shortTitle, PLAN_REASONS.shortTitle]);
  });
});
