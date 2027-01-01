// apps/web/components/patient-chart/visits/typedNumbers.test.ts
// Typed numbers of the vitals and labs forms that were stored as a different number (1,200
// kept as 1.2). A decimal comma and Arabic-Indic digits are read; a number that could be read
// two ways is refused with one plain sentence, and nothing is saved.
import { describe, expect, test } from "bun:test";
import type { ObservationRow } from "@firstline/shared/visits";
import {
  buildLabItems,
  buildLabUpdate,
  buildVitalUpdate,
  buildVitalsItems,
  emptyLabsDraft,
  emptyVitalsDraft,
  parseDecimal,
} from "./visitsHelpers";

const AT = "2026-12-12T09:00:00.000Z";
const HELP = "type a plain number, such as 2.5 or 2500, without thousands separators.";

function lab(over: Partial<ObservationRow> = {}): ObservationRow {
  return {
    id: "o1",
    patientId: "p1",
    encounterId: "e1",
    category: "laboratory",
    codeSystem: "http://loinc.org",
    code: "718-7",
    codeDisplay: "Hemoglobin",
    text: "Hemoglobin",
    valueNum: 13.1,
    unit: "g/dL",
    valueText: null,
    components: null,
    referenceRangeText: null,
    effectiveAt: AT,
    status: "final",
    note: null,
    source: "clinician",
    recordedById: "u1",
    recordedByName: "Nurse Sample",
    createdAt: AT,
    updatedAt: AT,
    ...over,
  };
}

describe("parseDecimal", () => {
  test("1,200 and 1.200 are not read as 1.2", () => {
    expect(parseDecimal("1,200")).toBeNaN();
    expect(parseDecimal("1.200")).toBeNaN();
  });

  test("a decimal comma and Arabic-Indic digits are read; English as before", () => {
    expect(parseDecimal("36,8")).toBe(36.8);
    expect(parseDecimal("١٢٠")).toBe(120);
    expect(parseDecimal("36.8")).toBe(36.8);
    expect(parseDecimal("120")).toBe(120);
    expect(parseDecimal("  ")).toBeNull();
  });
});

describe("vitals form", () => {
  test("a weight of 2,500 is refused with the sentence, nothing saved", () => {
    const d = emptyVitalsDraft("metric");
    d.fields.weight = { unit: "kg", value: "2,500" };
    expect(buildVitalsItems(d, { effectiveAt: AT })).toEqual({ ok: false, error: `Weight: ${HELP}` });
  });

  test("blood pressure 1.200 is refused with the sentence", () => {
    const d = emptyVitalsDraft("metric");
    d.systolic = "1.200";
    d.diastolic = "80";
    expect(buildVitalsItems(d, { effectiveAt: AT })).toEqual({ ok: false, error: `Systolic: ${HELP}` });
  });

  test("Arabic-Indic digits are read", () => {
    const d = emptyVitalsDraft("metric");
    d.systolic = "١٢٠";
    d.diastolic = "٨٠";
    const r = buildVitalsItems(d, { effectiveAt: AT });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value[0].components?.map((c) => c.value)).toEqual([120, 80]);
  });
});

describe("labs form", () => {
  test("a lab of 1,200 is refused, not stored as 1.2", () => {
    const d = emptyLabsDraft();
    d.values.hba1c = "1,200";
    expect(buildLabItems(d, { effectiveAt: AT })).toEqual({ ok: false, error: `HbA1c: ${HELP}` });
    d.values = {};
    d.other = [{ name: "Ferritin", value: "1.200", unit: "ng/mL" }];
    expect(buildLabItems(d, { effectiveAt: AT })).toEqual({ ok: false, error: `Ferritin: ${HELP}` });
  });

  test("a decimal comma is read; text stays text", () => {
    const d = emptyLabsDraft();
    d.values.hba1c = "5,6";
    d.other = [{ name: "Ferritin", value: "<10", unit: "ng/mL" }];
    const r = buildLabItems(d, { effectiveAt: AT });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value[0]).toMatchObject({ valueNum: 5.6 });
    expect(r.value[1]).toMatchObject({ valueText: "<10" });
  });

  test("a lab edit of 1,200 is refused", () => {
    expect(buildLabUpdate(lab(), "1,200")).toEqual({ ok: false, error: `Hemoglobin: ${HELP}` });
    expect(buildLabUpdate(lab(), "13,4")).toEqual({ ok: true, value: { valueNum: 13.4, valueText: null, unit: "g/dL" } });
  });

  test("a vital edit of 2.500 is refused", () => {
    const temp = lab({ category: "vital_signs", code: "8310-5", text: "Temperature", valueNum: 36.8, unit: "Cel" });
    expect(buildVitalUpdate(temp, { value: "36.800", unit: "Cel", systolic: "", diastolic: "" })).toEqual({
      ok: false,
      error: `Temperature: ${HELP}`,
    });
  });
});
