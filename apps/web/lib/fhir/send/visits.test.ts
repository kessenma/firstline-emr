import { describe, expect, test } from "bun:test";
import { rxLineId } from "../ids";
import { buildLabsDocument, labsCopyNumber, labsDocumentText, labsFileName } from "./labs";
import {
  encounterForSend,
  prescriptionItems,
  removedLineIds,
  toOpenEmrUnit,
  toSeconds,
  visitReason,
  vitalForSend,
  vitalProblem,
  VITAL_REASONS,
  type SendObservationRow,
} from "./visits";

const P = "a1b2c3d4-0000-4000-8000-000000000001";
const V = "b2c3d4e5-0000-4000-8000-000000000002";

function vital(over: Partial<SendObservationRow>): SendObservationRow {
  return {
    id: "c3d4e5f6-0000-4000-8000-000000000003",
    patientId: P,
    encounterId: V,
    category: "vital_signs",
    codeSystem: "http://loinc.org",
    code: "8310-5",
    text: "Temperature",
    valueNum: 37,
    unit: "Cel",
    effectiveAt: "2026-12-02T09:10:00.123Z",
    status: "final",
    ...over,
  };
}

describe("visits as OpenEMR takes them", () => {
  test("Encounter: class, full start to the second, reason with the Firstline author (Q86)", () => {
    const e = encounterForSend({ id: V, patientId: P, class: "VR", status: "finished", startAt: "2026-12-02T09:00:00.500Z", reasonText: null, recordedByName: "Dr Example" });
    expect(e.class?.code).toBe("VR");
    expect(e.period?.start).toBe("2026-12-02T09:00:00Z");
    expect(e.reasonCode?.[0]?.text).toBe("Video visit (recorded in Firstline by Dr Example)");
    expect(e.subject?.reference).toBe(`Patient/${P}`);
  });

  test("a removed or cancelled visit's reason says so (Q38)", () => {
    const base = { id: V, patientId: P, class: "AMB" as const, startAt: "2026-12-02T09:00:00Z", reasonText: "Made-up cough" };
    expect(visitReason({ ...base, status: "entered_in_error" })).toBe("Removed in Firstline (entered in error): Made-up cough");
    expect(visitReason({ ...base, status: "cancelled" })).toBe("Cancelled in Firstline: Made-up cough");
  });

  test("unit conversion matches OpenEMR's (VitalsStorageUnits, V20)", () => {
    expect(toOpenEmrUnit(37.2, "Cel", "degF")).toBeCloseTo(98.96, 2);
    expect(toOpenEmrUnit(70, "kg", "lb")).toBeCloseTo(154.3236, 3);
    expect(toOpenEmrUnit(175, "cm", "in")).toBeCloseTo(68.8976, 3);
    expect(toOpenEmrUnit(5, "furlong", "in")).toBeNull();
  });

  test("vital problems: BMI, zero, too high, unknown unit, not storable; fine values pass", () => {
    expect(vitalProblem(vital({}))).toBeNull();
    expect(vitalProblem(vital({ code: "39156-5", valueNum: 23, unit: "kg/m2" }))).toBe(VITAL_REASONS.bmi);
    expect(vitalProblem(vital({ code: "8302-2", valueNum: 0, unit: "cm" }))).toBe(VITAL_REASONS.notPositive);
    expect(vitalProblem(vital({ valueNum: 0 }))).toBeNull(); // 0 °C is 32 °F: OpenEMR stores it
    expect(vitalProblem(vital({ valueNum: 49 }))).toBe(VITAL_REASONS.tooLarge); // 120.2 degF
    expect(vitalProblem(vital({ unit: "K" }))).toBe(VITAL_REASONS.unknownUnit);
    expect(vitalProblem(vital({ code: "8287-5" }))).toBe(VITAL_REASONS.notStorable);
    const bp = vital({ code: "85354-9", valueNum: null, unit: null, components: [{ code: "8480-6", value: 120, unit: "mm[Hg]" }, { code: "8462-4", value: 80, unit: "mm[Hg]" }] });
    expect(vitalProblem(bp)).toBeNull();
    expect(vitalProblem({ ...bp, components: [{ code: "8480-6", value: 450, unit: "mm[Hg]" }] })).toBe(VITAL_REASONS.tooLarge);
  });

  test("vital Observation: LOINC, category, encounter, time to the second, BP as components", () => {
    const o = vitalForSend(vital({}));
    expect(o.code.coding?.[0]).toMatchObject({ system: "http://loinc.org", code: "8310-5" });
    expect(o.encounter?.reference).toBe(`Encounter/${V}`);
    expect(o.effectiveDateTime).toBe("2026-12-02T09:10:00Z");
    expect(o.valueQuantity).toMatchObject({ value: 37, code: "Cel", system: "http://unitsofmeasure.org" });
    const bp = vitalForSend(vital({ code: "85354-9", valueNum: null, components: [{ code: "8480-6", value: 120, unit: "mm[Hg]" }, { code: "8462-4", value: 80, unit: "mm[Hg]" }] }));
    expect(bp.valueQuantity).toBeUndefined();
    expect(bp.component?.map((c) => c.code.coding?.[0]?.code)).toEqual(["8480-6", "8462-4"]);
    expect(toSeconds(null)).toBeUndefined();
  });

  test("prescription items: the rows when there are some, else the JSON lines with the same ids", () => {
    const order = { id: "d4e5f6a7-0000-4000-8000-000000000004", patientId: P };
    const fromJson = prescriptionItems({ ...order, items: [] }, [{ medication: "Made-up A", dosage: "1", frequency: "daily" }, { medication: "" }]);
    expect(fromJson.map((i) => i.id)).toEqual([rxLineId(order.id, 0), rxLineId(order.id, 1)]);
    expect(fromJson[1].medicationText).toBeTruthy();
    expect(removedLineIds(order, 2)[0]).toBe(rxLineId(order.id, 2));
  });
});

describe("lab results document (Q76)", () => {
  const visit = { id: V, startAt: "2026-12-02T09:00:00Z" };
  const lab = (over: Partial<SendObservationRow>) => vital({ category: "laboratory", code: "4548-4", text: "HbA1c", valueNum: 5.4, unit: "%", ...over });

  test("file name and copy number use the visit date and id", () => {
    const doc = buildLabsDocument(visit, [lab({})]);
    expect(labsFileName(doc, 1)).toBe("Firstline labs 2026-12-02 b2c3d4e5 v1.txt");
    expect(labsCopyNumber(V, "Firstline labs 2026-12-03 b2c3d4e5 v4.txt")).toBe(4);
    expect(labsCopyNumber(V, "Firstline labs 2026-12-03 ffffffff v4.txt")).toBeNull();
  });

  test("content: removed results left out; the hash follows the results, not the wording", () => {
    const a = buildLabsDocument(visit, [lab({}), lab({ id: "x", status: "entered_in_error", text: "Removed" })]);
    expect(a.lines.map((l) => l.label)).toEqual(["HbA1c"]);
    const b = buildLabsDocument(visit, [lab({ valueNum: 6.1 })]);
    expect(b.hash).not.toBe(a.hash);
    expect(buildLabsDocument(visit, [lab({})]).hash).toBe(a.hash);
    const text = labsDocumentText(a, { firstName: "Test", lastName: "Madeup", mrn: 7 }, new Date("2026-12-13T10:00:00Z"));
    expect(text).toContain("Lab results, visit of 2026-12-02");
    expect(text).toContain("- HbA1c: 5.4 % (LOINC 4548-4)");
    expect(buildLabsDocument(visit, []).empty).toBe(true);
  });
});
