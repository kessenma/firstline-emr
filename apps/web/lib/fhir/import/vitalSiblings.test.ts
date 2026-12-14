import { describe, expect, test } from "bun:test";
import type { FhirResource, Observation } from "fhir/r4";
import type { ImportContext } from "../jobs/types";
import { linkKey } from "./ids";
import { emptyFacts, planImport, type PlanFacts } from "./plan";
import { SIBLING_VITAL_CODES, vitalSiblingGroup, vitalSiblingKey } from "./vitalSiblings";

// OpenEMR 8.6.0 shows one oxygen saturation under two Observation ids (V27). Made-up ids.
const SOURCE = "https://openemr.example.org";
const ctx: ImportContext = { serverUrl: "https://firstline.example.org", now: () => new Date("2026-12-14T12:00:00Z"), sourceSystem: SOURCE };
const JOB = "11111111-2222-4333-8444-555555555555";
const SEND_JOB = "22222222-2222-4333-8444-555555555555";
const PATIENT_EXT = "a374ff5f-530c-4695-8b05-aa2b9684c4dd";
const VISIT_EXT = "a374ff61-4398-42e8-871e-2cf8dc5ae312";
const OTHER_VISIT_EXT = "a374ff61-d15a-42bf-89b0-f1a3cf65672d";
const VALUED_ID = "a374ff61-6742-40c5-be98-eaebf4092180"; // the 2708-6 mapping: carries the value
const BARE_ID = "a374ff61-6742-4265-aa79-cf89a5603d4f"; // the 59408-5 mapping: what the send linked
const LOCAL_PATIENT = "00000000-0000-4000-8000-0000000000a1";
const LOCAL_VISIT = "00000000-0000-4000-8000-0000000000a2";
const LOCAL_SPO2 = "00000000-0000-4000-8000-0000000000a3";
/** Firstline keeps milliseconds; OpenEMR stores and answers whole seconds. */
const SENT_AT = "2026-12-14T06:15:51.970Z";
const OPENEMR_AT = "2026-12-14T06:15:51+00:00";

const VITALS = [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "vital-signs" }] }];
const SPO2_CODE = {
  text: "oxygen_saturation",
  coding: [
    { system: "http://loinc.org", code: "2708-6", display: "Oxygen saturation in Arterial blood" },
    { system: "http://loinc.org", code: "59408-5", display: "Oxygen saturation in Arterial blood by Pulse oximetry" },
  ],
};

function valued(over: Partial<Observation> = {}): Observation {
  return {
    resourceType: "Observation",
    id: VALUED_ID,
    status: "final",
    category: VITALS,
    code: SPO2_CODE,
    subject: { reference: `Patient/${PATIENT_EXT}` },
    encounter: { reference: `Encounter/${VISIT_EXT}` },
    effectiveDateTime: OPENEMR_AT,
    valueQuantity: { value: 97, unit: "%", system: "http://unitsofmeasure.org", code: "%" },
    ...over,
  };
}

/** The sibling OpenEMR answers the create with: same codings, no value (empty components). */
const bare = (): Observation => ({
  ...valued({ id: BARE_ID }),
  valueQuantity: undefined,
  component: [
    { code: { coding: [{ system: "http://loinc.org", code: "3151-8" }] }, dataAbsentReason: { coding: [{ code: "unknown" }] } },
    { code: { coding: [{ system: "http://loinc.org", code: "3150-0" }] }, dataAbsentReason: { coding: [{ code: "unknown" }] } },
  ],
});

/** Facts after a send: patient, visit and the SpO2 linked by the send job (to the bare id). */
function sentFacts(over: { edited?: boolean; at?: string; code?: string } = {}): PlanFacts {
  const facts = emptyFacts();
  const sent = { createdByJobId: SEND_JOB, localExists: true, editedHere: false, sentHere: true };
  facts.links.set(linkKey("Patient", PATIENT_EXT), { ...sent, localId: LOCAL_PATIENT });
  facts.links.set(linkKey("Encounter", VISIT_EXT), { ...sent, localId: LOCAL_VISIT });
  facts.links.set(linkKey("Observation", BARE_ID), { ...sent, localId: LOCAL_SPO2 });
  facts.encounterRows.set(LOCAL_VISIT, { patientId: LOCAL_PATIENT, startAt: "2026-12-14T06:15:00.000Z" });
  const key = vitalSiblingKey(VISIT_EXT, over.code ?? "59408-5", over.at ?? SENT_AT, "http://loinc.org")!;
  facts.sentVitalSiblings.set(key, { ...sent, localId: LOCAL_SPO2, editedHere: !!over.edited });
  return facts;
}

function plan(resources: FhirResource[], facts: PlanFacts) {
  return planImport(resources, facts, ctx, { jobId: JOB, sourceSystem: SOURCE, mode: "apply" });
}

describe("vitalSiblings: one OpenEMR value under two Observation ids", () => {
  test("only SpO2 has siblings: 59408-5 and 2708-6 share one group", () => {
    expect([...SIBLING_VITAL_CODES].sort()).toEqual(["2708-6", "59408-5"]);
    expect(vitalSiblingGroup("59408-5")).toBe(vitalSiblingGroup("2708-6"));
    expect(vitalSiblingGroup("59408-5")).not.toBeNull();
    // Codes with their own column in OpenEMR: heart rate, temperature, its location, BMI, head
    // circumference and its percentile, BP.
    for (const code of ["8867-4", "8310-5", "8327-9", "39156-5", "9843-4", "8289-1", "85354-9", "29463-7", "8302-2"])
      expect(vitalSiblingGroup(code)).toBeNull();
    expect(vitalSiblingGroup("59408-5", "http://snomed.info/sct")).toBeNull();
    expect(vitalSiblingGroup(null)).toBeNull();
  });

  test("key: visit, group and whole seconds; milliseconds and the zone spelling don't matter", () => {
    const a = vitalSiblingKey(VISIT_EXT, "59408-5", SENT_AT);
    expect(a).toBe(vitalSiblingKey(VISIT_EXT, "2708-6", OPENEMR_AT));
    expect(a).toBe(vitalSiblingKey(VISIT_EXT, "59408-5", new Date(SENT_AT)));
    expect(a).toBe(vitalSiblingKey(VISIT_EXT, "2708-6", "2026-12-14T01:15:51-05:00"));
    expect(a).not.toBe(vitalSiblingKey(VISIT_EXT, "59408-5", "2026-12-14T06:15:52Z"));
    expect(a).not.toBe(vitalSiblingKey(OTHER_VISIT_EXT, "59408-5", SENT_AT));
    expect(vitalSiblingKey(null, "59408-5", SENT_AT)).toBeNull();
    expect(vitalSiblingKey(VISIT_EXT, "8867-4", SENT_AT)).toBeNull();
    expect(vitalSiblingKey(VISIT_EXT, "59408-5", "not a time")).toBeNull();
  });
});

describe("a pull after a send: the valued SpO2 sibling is Firstline's own reading", () => {
  test("matched through the sent 59408-5 at the same visit and second: nothing new", () => {
    const { writes, report } = plan([valued(), bare()], sentFacts());
    expect(writes.filter((w) => w.op === "create_observation")).toEqual([]);
    expect(report.byType.Observation).toMatchObject({ new: 0, matched: 1 });
    // The bare sibling has no value and is skipped as before.
    expect(report.byType.Observation.skipped).toEqual([expect.objectContaining({ code: "no_value", count: 1 })]);
  });

  test("edited in Firstline since the send: kept, still not added", () => {
    const { writes, report } = plan([valued()], sentFacts({ edited: true }));
    expect(writes.filter((w) => w.op === "create_observation")).toEqual([]);
    expect(report.byType.Observation).toMatchObject({ new: 0, matched: 0, changedHereKept: 1 });
  });

  test("a reading sent as 2708-6 matches an incoming 59408-5 the same way", () => {
    const only59408: Observation = valued({ code: { coding: [{ system: "http://loinc.org", code: "59408-5" }] } });
    const { report } = plan([only59408], sentFacts({ code: "2708-6" }));
    expect(report.byType.Observation).toMatchObject({ new: 0, matched: 1 });
  });

  test("another second, another visit or another vital: imported as new", () => {
    const later = plan([valued({ effectiveDateTime: "2026-12-14T06:15:52+00:00" })], sentFacts());
    expect(later.report.byType.Observation).toMatchObject({ new: 1, matched: 0 });
    const facts = sentFacts();
    facts.links.set(linkKey("Encounter", OTHER_VISIT_EXT), { ...facts.links.get(linkKey("Encounter", VISIT_EXT))! });
    const elsewhere = plan([valued({ encounter: { reference: `Encounter/${OTHER_VISIT_EXT}` } })], facts);
    expect(elsewhere.report.byType.Observation).toMatchObject({ new: 1, matched: 0 });
    const pulse = plan(
      [valued({ id: "a374ff61-6742-40c5-be98-000000000001", code: { coding: [{ system: "http://loinc.org", code: "8867-4" }] }, valueQuantity: { value: 72, unit: "/min" } })],
      sentFacts(),
    );
    expect(pulse.report.byType.Observation).toMatchObject({ new: 1, matched: 0 });
  });

  test("a lab with an oxygen code is never matched as a sent vital", () => {
    const lab = valued({ category: [{ coding: [{ code: "laboratory" }] }] });
    expect(plan([lab], sentFacts()).report.byType.Observation).toMatchObject({ new: 1, matched: 0 });
  });

  test("without the send's link (before any send) the reading is new", () => {
    const facts = sentFacts();
    facts.sentVitalSiblings.clear();
    expect(plan([valued()], facts).report.byType.Observation).toMatchObject({ new: 1, matched: 0 });
  });
});
