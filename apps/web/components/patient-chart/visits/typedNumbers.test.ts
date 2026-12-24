// apps/web/components/patient-chart/visits/typedNumbers.test.ts
// The vitals and labs forms read typed numbers through the strict reader (plan D8): a decimal
// comma and Arabic digits are read, a number that could be 2.5 or 2500 is refused with one
// sentence and nothing is saved. What was read before is read the same.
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

const AT = "2026-12-23T10:00:00.000Z";
const help = (label: string) =>
  `${label}: type a plain number, such as 2.5 or 2500, without units or thousands separators.`;

function vitals(set: (d: ReturnType<typeof emptyVitalsDraft>) => void) {
  const d = emptyVitalsDraft("metric");
  set(d);
  return buildVitalsItems(d, { effectiveAt: AT });
}
function labs(set: (d: ReturnType<typeof emptyLabsDraft>) => void) {
  const d = emptyLabsDraft();
  set(d);
  return buildLabItems(d, { effectiveAt: AT });
}

describe("parseDecimal", () => {
  test("numbers read before are read the same", () => {
    for (const [typed, value] of [["2.5", 2.5], ["2", 2], ["36,8", 36.8], ["120", 120], [".5", 0.5], ["1.25", 1.25]] as const) {
      expect(parseDecimal(typed)).toBe(value);
    }
    expect(parseDecimal("  ")).toBeNull();
  });

  test("Arabic digits are read; 2,500 and 2.500 are not read as 2.5", () => {
    expect(parseDecimal("\u0661\u0662\u0660")).toBe(120);
    expect(Number.isNaN(parseDecimal("2,500"))).toBe(true);
    expect(Number.isNaN(parseDecimal("2.500"))).toBe(true);
  });
});

describe("vitals form", () => {
  test("a weight of 2,500 is refused with the help sentence; nothing is built", () => {
    expect(vitals((d) => (d.fields.weight.value = "2,500"))).toEqual({ ok: false, error: help("Weight") });
    expect(vitals((d) => (d.fields.temperature.value = "37.200"))).toEqual({ ok: false, error: help("Temperature") });
  });

  test("blood pressure: an unclear number is refused, Arabic digits are read", () => {
    expect(vitals((d) => { d.systolic = "1.200"; d.diastolic = "80"; })).toEqual({ ok: false, error: help("Systolic") });
    const r = vitals((d) => { d.systolic = "\u0661\u0662\u0660"; d.diastolic = "\u0668\u0660"; });
    expect(r.ok && r.value[0].components?.map((c) => c.value)).toEqual([120, 80]);
  });

  test("a decimal comma and Arabic digits are stored as the number typed", () => {
    const r = vitals((d) => { d.fields.temperature.value = "37,2"; d.fields.heart_rate.value = "\u0667\u0662"; });
    expect(r.ok && r.value.map((i) => i.valueNum)).toEqual([37.2, 72]);
  });

  test("what was refused before keeps its sentence", () => {
    expect(vitals((d) => (d.fields.weight.value = "abc"))).toEqual({ ok: false, error: "Weight: enter a number" });
    expect(vitals((d) => { d.systolic = "abc"; d.diastolic = "80"; })).toEqual({ ok: false, error: "Systolic: enter a number" });
  });
});

describe("labs form", () => {
  test("1,200 in a number lab or an other test is refused, not stored as 1.2", () => {
    expect(labs((d) => (d.values.alt = "1,200"))).toEqual({ ok: false, error: help("ALT") });
    expect(labs((d) => (d.other = [{ name: "Ferritin", value: "1,200", unit: "ng/mL" }]))).toEqual({ ok: false, error: help("Ferritin") });
  });

  test("Arabic digits are stored as a number, not as text", () => {
    const r = labs((d) => (d.values.hemoglobin = "\u0661\u0662\u066b\u0665"));
    expect(r.ok && r.value[0].valueNum).toBe(12.5);
    expect(r.ok && r.value[0].valueText).toBeUndefined();
  });

  test("text results stay text, as before", () => {
    for (const typed of ["Negative", "<0.5", "2,5 mg", "2.5.1"]) {
      const r = labs((d) => (d.values.crp = typed));
      expect(r.ok && r.value[0].valueText).toBe(typed);
    }
    const r = labs((d) => (d.values.crp = "2,5"));
    expect(r.ok && r.value[0].valueNum).toBe(2.5);
  });
});

describe("edits", () => {
  const row = (over: Partial<ObservationRow>): ObservationRow =>
    ({ id: "o1", patientId: "p1", encounterId: null, category: "laboratory", codeSystem: null, code: "1742-6", codeDisplay: "ALT", text: "ALT", valueNum: 30, unit: "U/L", valueText: null, components: null, referenceRangeText: null, effectiveAt: AT, status: "final", note: null, source: "web", recordedById: null, recordedByName: null, removedAt: null, createdAt: AT, updatedAt: AT, ...over }) as unknown as ObservationRow;

  test("a lab edited to 1,200 is refused; to 1200 it is saved", () => {
    expect(buildLabUpdate(row({}), "1,200")).toEqual({ ok: false, error: help("ALT") });
    expect(buildLabUpdate(row({}), "1200")).toEqual({ ok: true, value: { valueNum: 1200, valueText: null, unit: "U/L" } });
  });

  test("a pulse edited to 7.200 is refused", () => {
    const pulse = row({ category: "vital_signs", code: "8867-4", codeDisplay: "Heart rate", text: "Pulse", valueNum: 72, unit: "/min" });
    expect(buildVitalUpdate(pulse, { value: "7.200", unit: "/min", systolic: "", diastolic: "" })).toEqual({ ok: false, error: help("Pulse") });
  });
});
