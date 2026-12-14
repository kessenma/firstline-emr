import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { rxLineId } from "@/lib/fhir/ids";
import { isEmptyRxLine, planRxItems, rxItemId, storableRxLines } from "./items";

const ORDER = "8d0e7a61-3b9c-4c1e-9a55-0f7b2f1e6c10";
const PATIENT = "5f1c2d3e-4a5b-4c6d-8e7f-901234567890";

describe("rxItemId", () => {
  test("is the id exported files already gave the line", () => {
    expect(rxItemId(ORDER, 0)).toBe(rxLineId(ORDER, 0));
    expect(rxItemId(ORDER.toUpperCase(), 2)).toBe(rxLineId(ORDER, 2));
    expect(rxItemId(ORDER, 1)).not.toBe(rxItemId(ORDER, 0));
  });
});

describe("planRxItems", () => {
  test("one row per line, position = index, text trimmed", () => {
    const rows = planRxItems({
      id: ORDER,
      patientId: PATIENT,
      prescriptions: [
        { medication: " Amoxicillin 500 mg ", dosage: "1 tablet", frequency: "3 times a day", diagnosis: "Otitis media" },
        { medication: "Paracetamol", dosage: "", frequency: "  ", diagnosis: "" },
        { medication: "Omeprazole", dosage: "20 mg", frequency: "daily", diagnosis: "Reflux" },
      ],
    });
    expect(rows.map((r) => [r.position, r.medicationText, r.dosage, r.frequency, r.diagnosisText])).toEqual([
      [0, "Amoxicillin 500 mg", "1 tablet", "3 times a day", "Otitis media"],
      [1, "Paracetamol", null, null, null],
      [2, "Omeprazole", "20 mg", "daily", "Reflux"],
    ]);
    expect(rows.map((r) => r.id)).toEqual([0, 1, 2].map((i) => rxLineId(ORDER, i)));
    expect(rows.every((r) => r.rxOrderId === ORDER && r.patientId === PATIENT)).toBe(true);
  });

  test("empty and malformed lines get no row; the others keep their index", () => {
    const rows = planRxItems({
      id: ORDER,
      patientId: PATIENT,
      prescriptions: [
        { medication: "", dosage: " ", frequency: "", diagnosis: "" },
        null,
        "Ibuprofen",
        { medication: 5, dosage: "2 tablets" },
        { medication: "Ibuprofen\t" },
      ],
    });
    expect(rows.map((r) => [r.position, r.medicationText, r.dosage])).toEqual([
      [3, "", "2 tablets"],
      [4, "Ibuprofen", null],
    ]);
  });

  test("not an array → no rows", () => {
    expect(planRxItems({ id: ORDER, patientId: PATIENT, prescriptions: null })).toEqual([]);
    expect(planRxItems({ id: ORDER, patientId: PATIENT, prescriptions: { medication: "x" } })).toEqual([]);
  });

  test("the contract fixture's items are what the planner makes from its JSON", () => {
    const fixture = JSON.parse(
      readFileSync(join(import.meta.dir, "../fhir/__fixtures__/firstline/prescription-items.json"), "utf8"),
    );
    const planned = planRxItems({ id: fixture.id, patientId: fixture.patientId, prescriptions: fixture.prescriptions });
    expect(fixture.items).toEqual(planned.map(({ patientId: _p, ...rest }) => rest));
    expect(fixture.items.map((i: { id: string }) => i.id)).toEqual([0, 1, 2].map((n) => rxLineId(fixture.id, n)));
  });
});

describe("isEmptyRxLine and storableRxLines (the routes' rule)", () => {
  test("a line is empty when it has none of the four fields, or isn't an object", () => {
    expect(isEmptyRxLine({ medication: "  ", dosage: "", frequency: null, diagnosis: undefined })).toBe(true);
    expect(isEmptyRxLine({})).toBe(true);
    expect(isEmptyRxLine("Paracetamol")).toBe(true);
    expect(isEmptyRxLine(null)).toBe(true);
    expect(isEmptyRxLine([{ medication: "x" }])).toBe(true);
    expect(isEmptyRxLine({ diagnosis: "Pain" })).toBe(false);
    expect(isEmptyRxLine({ medication: "Paracetamol" })).toBe(false);
  });

  test("stored lines are exactly the lines that get an item row, in order", () => {
    const lines = [{ medication: "A" }, { medication: " " }, "x", { dosage: "5 mg" }, { medication: "C" }];
    const stored = storableRxLines(lines);
    expect(stored).toEqual([{ medication: "A" }, { dosage: "5 mg" }, { medication: "C" }]);
    const rows = planRxItems({ id: ORDER, patientId: PATIENT, prescriptions: stored });
    expect(rows.map((r) => r.position)).toEqual([0, 1, 2]);
    expect(storableRxLines(null)).toEqual([]);
    expect(storableRxLines("x")).toEqual([]);
  });
});
