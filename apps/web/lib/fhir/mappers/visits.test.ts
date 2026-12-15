import { describe, expect, test } from "bun:test";
import * as encounter from "./encounter";
import * as observation from "./observation";
import * as prescription from "./prescription";
import * as note from "./note";
import { rxLineId } from "../ids";
import { mapResource } from "../import/mapResource";
import { bmiForVisit, type ObservationRow } from "@firstline/shared/visits";
import encounterFixture from "../__fixtures__/firstline/encounter.json";
import observationsFixture from "../__fixtures__/firstline/observations.json";
import prescriptionFixture from "../__fixtures__/firstline/prescription-items.json";
import type { EncounterRowInput } from "./encounter";
import type { ObservationRowInput } from "./observation";
import type { PrescriptionWithItemsInput } from "./prescription";

const ctx = { serverUrl: "https://emr.example.org/", now: () => new Date("2026-12-13T09:00:00Z") };
const visit = encounterFixture as EncounterRowInput;
const observations = observationsFixture as ObservationRowInput[];
const byCode = (code: string) => observations.find((o) => o.code === code)!;

describe("visit → Encounter", () => {
  test("class, status, period, reason, author as text, no Practitioner reference", () => {
    expect(encounter.toFhir(visit, ctx)).toEqual({
      resourceType: "Encounter",
      id: visit.id,
      meta: { source: "https://emr.example.org", lastUpdated: "2026-12-08T09:50:00.000Z" },
      status: "finished",
      class: {
        system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
        code: "AMB",
        display: "ambulatory",
      },
      subject: { reference: `Patient/${visit.patientId}` },
      participant: [{ individual: { display: "Dr. Sami Test" } }],
      period: { start: "2026-12-08T09:15:00.000Z", end: "2026-12-08T09:45:00.000Z" },
      reasonCode: [{ text: "Pre-op check before tibia surgery" }],
    });
  });

  test("video visit in progress at a mission; every status maps", () => {
    const e = encounter.toFhir(
      { ...visit, class: "VR", status: "in_progress", endAt: null, missionId: "m-1", recordedByName: null },
      ctx,
    );
    expect(e.class).toMatchObject({ code: "VR", display: "virtual" });
    expect(e.status).toBe("in-progress");
    expect(e.period).toEqual({ start: "2026-12-08T09:15:00.000Z" });
    expect(e.location).toEqual([{ location: { reference: "Location/m-1" } }]);
    expect(e.participant).toBeUndefined();
    expect(
      (["planned", "in_progress", "finished", "cancelled", "entered_in_error"] as const).map(
        encounter.encounterStatusToFhir,
      ),
    ).toEqual(["planned", "in-progress", "finished", "cancelled", "entered-in-error"]);
  });
});

describe("vital or lab → Observation", () => {
  test("temperature: LOINC + label, UCUM quantity, visit, time, performer as text", () => {
    expect(observation.toFhir(byCode("8310-5"), ctx)).toEqual({
      resourceType: "Observation",
      id: "e1a2b3c4-0001-4a5b-8c6d-7e8f9a0b1c01",
      meta: { source: "https://emr.example.org", lastUpdated: "2026-12-08T09:20:00.000Z" },
      status: "final",
      category: [
        {
          coding: [
            {
              system: "http://terminology.hl7.org/CodeSystem/observation-category",
              code: "vital-signs",
              display: "Vital Signs",
            },
          ],
        },
      ],
      code: {
        coding: [{ system: "http://loinc.org", code: "8310-5", display: "Body temperature" }],
        text: "Temperature",
      },
      subject: { reference: `Patient/${visit.patientId}` },
      encounter: { reference: `Encounter/${visit.id}` },
      effectiveDateTime: "2026-12-08T09:20:00.000Z",
      performer: [{ display: "Dr. Sami Test" }],
      valueQuantity: { value: 37.2, unit: "°C", system: "http://unitsofmeasure.org", code: "Cel" },
    });
  });

  test("blood pressure: one reading, systolic and diastolic components, no top-level value", () => {
    const bp = observation.toFhir(byCode("85354-9"), ctx);
    expect(bp.valueQuantity).toBeUndefined();
    expect(bp.dataAbsentReason).toBeUndefined();
    expect(bp.component).toEqual([
      {
        code: { coding: [{ system: "http://loinc.org", code: "8480-6", display: "Systolic blood pressure" }] },
        valueQuantity: { value: 124, unit: "mmHg", system: "http://unitsofmeasure.org", code: "mm[Hg]" },
      },
      {
        code: { coding: [{ system: "http://loinc.org", code: "8462-4", display: "Diastolic blood pressure" }] },
        valueQuantity: { value: 82, unit: "mmHg", system: "http://unitsofmeasure.org", code: "mm[Hg]" },
      },
    ]);
  });

  test("weight in pounds keeps its unit; labs: laboratory category, range, text value", () => {
    expect(observation.toFhir(byCode("29463-7"), ctx).valueQuantity).toEqual({
      value: 154,
      unit: "lb",
      system: "http://unitsofmeasure.org",
      code: "[lb_av]",
    });
    const a1c = observation.toFhir(byCode("4548-4"), ctx);
    expect(a1c.category?.[0].coding?.[0].code).toBe("laboratory");
    expect(a1c.referenceRange).toEqual([{ text: "4.0-5.6 %" }]);
    expect(a1c.valueQuantity).toMatchObject({ value: 5.9, code: "%" });
    const typeAndScreen = observation.toFhir(byCode("882-1"), ctx);
    expect(typeAndScreen.valueString).toBe("O+");
    expect(typeAndScreen.valueQuantity).toBeUndefined();
  });

  test("SpO2 also carries 2708-6 (R4 vital-signs profile); import keeps 59408-5", () => {
    const spo2 = observation.toFhir(
      { ...byCode("8310-5"), code: "59408-5", codeDisplay: null, text: "SpO2", valueNum: 97, unit: "%" },
      ctx,
    );
    expect(spo2.code.coding?.map((c) => c.code)).toEqual(["59408-5", "2708-6"]);
    const back = mapResource(spo2, { ...ctx, serverUrl: "https://other.example.org", sourceSystem: "x" });
    expect(back).toMatchObject({ kind: "observation", observation: { code: "59408-5", text: "SpO2" } });
  });

  test("an uncoded lab keeps its name as code.text; no value says data absent; removed rows", () => {
    const lab = observation.toFhir(
      { ...byCode("4548-4"), code: null, codeSystem: null, codeDisplay: null, text: "Ferritin", valueNum: null, unit: null },
      ctx,
    );
    expect(lab.code).toEqual({ text: "Ferritin" });
    expect(lab.dataAbsentReason?.coding?.[0]).toMatchObject({ code: "unknown" });
    expect(observation.toFhir({ ...byCode("8310-5"), status: "entered_in_error" }, ctx).status).toBe(
      "entered-in-error",
    );
  });

  test("BMI of the visit: 39156-5 from its height and weight, stable id, derived from both", () => {
    const rows = observations.map((o) => ({ ...o, encounterId: o.encounterId ?? null })) as unknown as ObservationRow[];
    const bmi = bmiForVisit(visit.id, rows)!;
    // 154 lb = 69.85 kg; 1.68 m → 24.7.
    expect(bmi.value).toBe(24.7);
    const obs = observation.bmiToFhir(
      { patientId: visit.patientId, encounterId: visit.id, bmi, effectiveAt: "2026-12-08T09:21:00.000Z" },
      ctx,
    );
    expect(obs.id).toBe(observation.bmiObservationId(visit.id));
    expect(obs.code.coding?.[0]).toMatchObject({ system: "http://loinc.org", code: "39156-5" });
    expect(obs.valueQuantity).toEqual({ value: 24.7, unit: "kg/m2", system: "http://unitsofmeasure.org", code: "kg/m2" });
    expect(obs.derivedFrom).toEqual([
      { reference: `Observation/${bmi.heightObservationId}` },
      { reference: `Observation/${bmi.weightObservationId}` },
    ]);
    expect(obs.encounter).toEqual({ reference: `Encounter/${visit.id}` });
  });

  test("BMI's meta.lastUpdated: the latest change of its visit or its height and weight", async () => {
    const { visitBmiObservations } = await import("../export/visits");
    const h = byCode("8302-2");
    const w = byCode("29463-7");
    const others = observations.filter((o) => o !== h && o !== w);
    const at = (iso: string) => new Date(iso);
    const make = (visitAt: string, hAt: string, wAt: string, otherAt = "2026-12-20T00:00:00.000Z") =>
      visitBmiObservations(
        [{ ...visit, updatedAt: at(visitAt) }],
        [{ ...h, updatedAt: at(hAt) }, { ...w, updatedAt: at(wAt) }, ...others.map((o) => ({ ...o, updatedAt: at(otherAt) }))],
        ctx,
      )[0].meta?.lastUpdated;
    // A later temperature or lab of the same visit doesn't change the BMI.
    expect(make("2026-12-08T09:50:00.000Z", "2026-12-08T09:21:00.000Z", "2026-12-08T09:22:00.000Z")).toBe("2026-12-08T09:50:00.000Z");
    expect(make("2026-12-08T09:50:00.000Z", "2026-12-09T10:00:00.000Z", "2026-12-08T09:22:00.000Z")).toBe("2026-12-09T10:00:00.000Z");
    expect(make("2026-12-08T09:50:00.000Z", "2026-12-08T09:21:00.000Z", "2026-12-10T11:00:00.000Z")).toBe("2026-12-10T11:00:00.000Z");
  });
});

describe("prescription rows → MedicationRequest orders", () => {
  const rx = prescriptionFixture as unknown as PrescriptionWithItemsInput & { prescriptions: unknown };

  test("one order per item with the item's id (= rxLineId), community, visit, coding when coded", () => {
    const items = rx.items.map((i, n) => (n === 0 ? { ...i, codeSystem: "http://www.nlm.nih.gov/research/umls/rxnorm", code: "308191" } : i));
    const out = prescription.toFhirItems({ ...rx, items }, ctx);
    expect(out.map((r) => r.id)).toEqual([0, 1, 2].map((n) => rxLineId(rx.id, n)));
    expect(out[0]).toMatchObject({
      intent: "order",
      status: "active",
      category: [{ coding: [{ code: "community" }] }],
      encounter: { reference: `Encounter/${rx.encounterId}` },
      groupIdentifier: { system: "https://emr.example.org/ns/rx-order", value: "RX-2026-0042" },
      medicationCodeableConcept: {
        coding: [{ system: "http://www.nlm.nih.gov/research/umls/rxnorm", code: "308191" }],
        text: "Amoxicillin 500 mg",
      },
      dosageInstruction: [{ text: "1 capsule, 3 times a day for 7 days" }],
      reasonCode: [{ text: "Wound infection" }],
    });
    expect(out[2].reasonCode).toBeUndefined();
  });

  test("ids stay the same across exports and match the JSON lines of before Phase 4", () => {
    const fromRows = prescription.toFhirItems(rx, ctx).map((r) => r.id);
    const fromJson = prescription
      .toFhir({ ...rx, prescriptions: rx.prescriptions as never }, ctx)
      .map((r) => r.id);
    expect(fromRows).toEqual(fromJson);
    expect(prescription.toFhirItems(rx, ctx)).toEqual(prescription.toFhirItems(rx, ctx));
    // An empty JSON line gets no row, and the lines after it keep their index (and id).
    const gap = prescription.itemsFromJson({
      id: rx.id,
      prescriptions: [{ medication: "A" }, { medication: "  ", dosage: "" }, { medication: "C" }],
    });
    expect(gap.map((i) => [i.position, i.id])).toEqual([
      [0, rxLineId(rx.id, 0)],
      [2, rxLineId(rx.id, 2)],
    ]);
  });

  test("status comes from the order", () => {
    expect(prescription.toFhirItems({ ...rx, cancelledAt: "2026-12-09T00:00:00Z" }, ctx)[0].status).toBe("cancelled");
    expect(prescription.toFhirItems({ ...rx, rxStatus: "completed" }, ctx)[0].status).toBe("completed");
  });
});

test("a note with a visit carries context.encounter", () => {
  const doc = note.toFhir(
    {
      id: "6a3b1f0e-1d7e-4b8f-9c2a-0d1e2f3a4b00",
      patientId: visit.patientId,
      noteType: "blank",
      date: "2026-12-08T09:40:00.000Z",
      authorName: "Dr. Sami Test",
      content: { noteField: "Fit for surgery (made-up)." },
      draft: false,
      encounterId: visit.id,
    },
    ctx,
  )!;
  expect(doc.context).toEqual({ encounter: [{ reference: `Encounter/${visit.id}` }] });
});
