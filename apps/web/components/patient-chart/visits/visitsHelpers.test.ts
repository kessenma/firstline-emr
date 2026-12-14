// apps/web/components/patient-chart/visits/visitsHelpers.test.ts
import { describe, expect, test } from "bun:test";
import type { EncounterRow, ObservationRow } from "@firstline/shared/visits";
import {
  buildLabItems,
  buildLabUpdate,
  buildVitalUpdate,
  buildVitalsItems,
  bmiLineForExport,
  dayVisitFor,
  draftBmi,
  emptyLabsDraft,
  emptyVitalsDraft,
  formatObservationValue,
  isObservationOutsideRange,
  latestVisitBmi,
  latestVitals,
  noteVisitForExport,
  parseDecimal,
  sortLabs,
  sortVitals,
  splitPrescriptionsForExport,
  visitsForExport,
  visitSummaryLine,
  vitalsSummary,
  vitalsWarnings,
  vitalEditDraftOf,
} from "./visitsHelpers";

const AT = "2026-12-12T09:00:00.000Z";

function enc(over: Partial<EncounterRow> = {}): EncounterRow {
  return {
    id: "e1",
    patientId: "p1",
    class: "AMB",
    status: "in_progress",
    startAt: AT,
    endAt: null,
    reasonText: "Pre-op check",
    missionId: null,
    videoCallSessionId: null,
    source: "clinician",
    recordedById: "u1",
    recordedByName: "Dr Sample Person",
    note: "Seen with interpreter",
    createdAt: AT,
    updatedAt: AT,
    ...over,
  };
}

function obs(over: Partial<ObservationRow> = {}): ObservationRow {
  return {
    id: "o1",
    patientId: "p1",
    encounterId: "e1",
    category: "vital_signs",
    codeSystem: "http://loinc.org",
    code: "8310-5",
    codeDisplay: "Body temperature",
    text: "Temperature",
    valueNum: 36.8,
    unit: "Cel",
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

const bp = (sys: number, dia: number, over: Partial<ObservationRow> = {}) =>
  obs({
    id: "bp",
    code: "85354-9",
    text: "Blood pressure",
    valueNum: null,
    unit: null,
    components: [
      { code: "8480-6", value: sys, unit: "mm[Hg]" },
      { code: "8462-4", value: dia, unit: "mm[Hg]" },
    ],
    ...over,
  });

describe("parseDecimal", () => {
  test("reads numbers, commas, empty and junk", () => {
    expect(parseDecimal("36.8")).toBe(36.8);
    expect(parseDecimal("36,8")).toBe(36.8);
    expect(parseDecimal("  ")).toBeNull();
    expect(Number.isNaN(parseDecimal("abc") as number)).toBe(true);
  });
});

describe("vitals form", () => {
  test("blood pressure is one reading with two parts; empty fields are skipped", () => {
    const d = emptyVitalsDraft();
    d.systolic = "128";
    d.diastolic = "82";
    d.fields.temperature.value = "98.6";
    d.fields.temperature.unit = "[degF]";
    const r = buildVitalsItems(d, { effectiveAt: AT });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toHaveLength(2);
    const [temp, pressure] = r.value;
    expect(temp).toMatchObject({ code: "8310-5", valueNum: 98.6, unit: "[degF]" });
    expect(temp.encounterId).toBeUndefined();
    expect(pressure.code).toBe("85354-9");
    expect(pressure.components).toEqual([
      { code: "8480-6", value: 128, unit: "mm[Hg]" },
      { code: "8462-4", value: 82, unit: "mm[Hg]" },
    ]);
  });

  test("a chosen visit goes on every item", () => {
    const d = emptyVitalsDraft();
    d.fields.heart_rate.value = "84";
    const r = buildVitalsItems(d, { effectiveAt: AT, encounterId: "e9" });
    expect(r.ok && r.value[0].encounterId).toBe("e9");
  });

  test("half a blood pressure, nothing typed, or junk are refused", () => {
    const d = emptyVitalsDraft();
    expect(buildVitalsItems(d, { effectiveAt: AT }).ok).toBe(false);
    d.systolic = "120";
    expect(buildVitalsItems(d, { effectiveAt: AT })).toEqual({
      ok: false,
      error: "Blood pressure: enter both systolic and diastolic",
    });
    d.diastolic = "130";
    expect(buildVitalsItems(d, { effectiveAt: AT }).ok).toBe(false);
    const e = emptyVitalsDraft();
    e.fields.weight.value = "eighty";
    expect(buildVitalsItems(e, { effectiveAt: AT }).ok).toBe(false);
  });

  test("out-of-range values warn but still build", () => {
    const d = emptyVitalsDraft();
    d.fields.temperature.value = "46";
    expect(vitalsWarnings(d)).toEqual(["Temperature"]);
    expect(buildVitalsItems(d, { effectiveAt: AT }).ok).toBe(true);
    // The same number in °F is in range.
    d.fields.temperature.unit = "[degF]";
    d.fields.temperature.value = "101";
    expect(vitalsWarnings(d)).toEqual([]);
  });

  test("BMI from the typed height and weight, any unit", () => {
    const d = emptyVitalsDraft();
    d.fields.height.value = "176";
    d.fields.weight.value = "81.5";
    expect(draftBmi(d)).toBe(26.3);
    d.fields.weight.unit = "[lb_av]";
    d.fields.weight.value = "179.7";
    expect(draftBmi(d)).toBe(26.3);
    d.fields.height.value = "";
    expect(draftBmi(d)).toBeNull();
  });
});

describe("editing a vital", () => {
  test("unchanged is null; a new value or unit is a patch", () => {
    const t = obs();
    expect(buildVitalUpdate(t, { value: "36.8", unit: "Cel", systolic: "", diastolic: "" })).toEqual({ ok: true, value: null });
    expect(buildVitalUpdate(t, { value: "37.2", unit: "Cel", systolic: "", diastolic: "" })).toEqual({
      ok: true,
      value: { valueNum: 37.2, unit: "Cel" },
    });
    expect(buildVitalUpdate(t, { value: "", unit: "Cel", systolic: "", diastolic: "" }).ok).toBe(false);
  });

  test("blood pressure edits both parts together", () => {
    const r = buildVitalUpdate(bp(128, 82), { value: "", unit: "", systolic: "132", diastolic: "84" });
    expect(r.ok && r.value?.components?.map((c) => c.value)).toEqual([132, 84]);
  });
});

describe("labs form", () => {
  test("pre-op labs: numbers with their unit, text as text; other needs a name", () => {
    const d = emptyLabsDraft();
    d.values.hba1c = "5.6";
    d.ranges.hba1c = "4.0-5.6";
    d.values.type_and_screen = "O positive";
    d.other = [{ name: "Ferritin", value: "<10", unit: "ng/mL" }];
    const r = buildLabItems(d, { effectiveAt: AT });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value[0]).toMatchObject({ code: "4548-4", valueNum: 5.6, unit: "%", referenceRangeText: "4.0-5.6" });
    expect(r.value.find((i) => i.text === "Type and screen")).toMatchObject({ valueText: "O positive" });
    expect(r.value.find((i) => i.text === "Ferritin")).toMatchObject({ valueText: "<10" });
    d.other = [{ name: "", value: "12", unit: "" }];
    expect(buildLabItems(d, { effectiveAt: AT }).ok).toBe(false);
  });

  test("lab edit switches between number and text", () => {
    const hb = obs({ category: "laboratory", code: "718-7", text: "Hemoglobin", valueNum: 13.1, unit: "g/dL" });
    expect(buildLabUpdate(hb, "13.1")).toEqual({ ok: true, value: null });
    expect(buildLabUpdate(hb, "Haemolysed")).toEqual({ ok: true, value: { valueText: "Haemolysed", valueNum: null } });
  });
});

describe("display", () => {
  test("values with units", () => {
    expect(formatObservationValue(obs())).toBe("36.8 °C");
    expect(formatObservationValue(bp(128, 82))).toBe("128/82 mmHg");
    expect(formatObservationValue(obs({ code: "59408-5", text: "SpO2", valueNum: 98, unit: "%" }))).toBe("98%");
  });

  test("range flags for vitals only", () => {
    expect(isObservationOutsideRange(bp(270, 82))).toBe(true);
    expect(isObservationOutsideRange(bp(128, 82))).toBe(false);
    expect(isObservationOutsideRange(obs({ valueNum: 46 }))).toBe(true);
  });

  test("latest of each vital, removed rows left out, form order", () => {
    const rows = [
      obs({ id: "a", valueNum: 37.5, effectiveAt: "2026-12-12T10:00:00.000Z" }),
      obs({ id: "b", valueNum: 36.6 }),
      bp(120, 80),
      obs({ id: "c", valueNum: 39, effectiveAt: "2026-12-12T11:00:00.000Z", status: "entered_in_error" }),
    ];
    const latest = latestVitals(rows);
    expect(latest.map((l) => l.key)).toEqual(["temperature", "blood_pressure"]);
    expect(latest[0].obs.id).toBe("a");
    expect(vitalsSummary(rows)).toBe("Temp 37.5 °C · BP 120/80 mmHg");
    expect(sortVitals(rows).map((r) => r.id)).toEqual(["a", "b", "bp"]);
  });

  test("labs sort in pre-op order, then by name", () => {
    const labs = [
      obs({ id: "z", category: "laboratory", code: null, text: "Zinc" }),
      obs({ id: "hb", category: "laboratory", code: "718-7", text: "Hemoglobin" }),
      obs({ id: "a1c", category: "laboratory", code: "4548-4", text: "HbA1c" }),
    ];
    expect(sortLabs(labs).map((r) => r.id)).toEqual(["a1c", "hb", "z"]);
  });
});

describe("the day's visit", () => {
  test("open visit of today; none when only finished or other days", () => {
    const now = new Date(2026, 11, 12, 15, 0);
    const morning = new Date(2026, 11, 12, 9, 0).toISOString();
    const evening = new Date(2026, 11, 12, 19, 0).toISOString();
    const yesterday = new Date(2026, 11, 11, 9, 0).toISOString();
    const list = [
      enc({ id: "late", startAt: evening, status: "planned" }),
      enc({ id: "am", startAt: morning }),
      enc({ id: "old", startAt: yesterday }),
    ];
    expect(dayVisitFor(list, now)?.id).toBe("am");
    expect(dayVisitFor([enc({ id: "late", startAt: evening, status: "planned" })], now)?.id).toBe("late");
    expect(dayVisitFor([enc({ startAt: morning, status: "finished" })], now)).toBeNull();
    expect(dayVisitFor([enc({ startAt: yesterday })], now)).toBeNull();
  });
});

describe("PDF", () => {
  const encounters = [enc(), enc({ id: "gone", status: "entered_in_error" })];
  const observations = [
    obs(),
    bp(128, 82),
    obs({ id: "h", code: "8302-2", text: "Height", valueNum: 176, unit: "cm" }),
    obs({ id: "w", code: "29463-7", text: "Body weight", valueNum: 81.5, unit: "kg" }),
    obs({ id: "lab", category: "laboratory", code: "718-7", text: "Hemoglobin", valueNum: 13.1, unit: "g/dL", referenceRangeText: "12-16" }),
  ];

  test("Full: date and time, staff name, visit note, vitals, BMI, labs; removed visits left out", () => {
    const [v, ...rest] = visitsForExport(encounters, observations, "full");
    expect(rest).toHaveLength(0);
    expect(v.recordedBy).toBe("Dr Sample Person");
    expect(v.note).toBe("Seen with interpreter");
    expect(v.vitals.map((l) => l.value)).toContain("128/82 mmHg");
    expect(v.bmi).toBe(26.3);
    expect(v.labs).toEqual([{ label: "Hemoglobin", value: "13.1 g/dL", range: "12-16" }]);
  });

  test("Anonymous: no staff names, no visit reason or note, no time of day", () => {
    const [full] = visitsForExport(encounters, observations, "full");
    const [anon] = visitsForExport(encounters, observations, "anon");
    expect(full.reason).toBe("Pre-op check");
    expect(anon.reason).toBeNull();
    expect(anon.recordedBy).toBeNull();
    expect(anon.note).toBeNull();
    expect(anon.when.length).toBeLessThan(full.when.length);
    expect(JSON.stringify(anon)).not.toContain("Sample");
    expect(JSON.stringify(anon)).not.toContain("Pre-op check");
    expect(JSON.stringify(anon)).not.toContain("interpreter");
    // Kind, status, vitals and labs stay.
    expect(anon.classLabel).toBe(full.classLabel);
    expect(anon.statusLabel).toBe(full.statusLabel);
    expect(anon.vitals).toEqual(full.vitals);
    expect(anon.labs).toEqual(full.labs);
    expect(anon.bmi).toBe(full.bmi);
  });

  test("a note's visit: date and kind, no reason; nothing for no visit or a removed one", () => {
    const tag = noteVisitForExport(encounters, "e1");
    expect(tag).toStartWith("Visit: ");
    expect(tag).toContain("In person");
    expect(tag).not.toContain("Pre-op check");
    expect(noteVisitForExport(encounters, null)).toBeNull();
    expect(noteVisitForExport(encounters, "gone")).toBeNull();
    expect(noteVisitForExport(encounters, "unknown")).toBeNull();
  });

  test("BMI line: the typed BMI beside the newest worked-out one", () => {
    const older = enc({ id: "e0", startAt: "2026-11-01T09:00:00.000Z" });
    const rows = [
      ...observations,
      obs({ id: "h0", encounterId: "e0", code: "8302-2", text: "Height", valueNum: 176, unit: "cm" }),
      obs({ id: "w0", encounterId: "e0", code: "29463-7", text: "Body weight", valueNum: 70, unit: "kg" }),
    ];
    const line = bmiLineForExport(" 24.9 ", [enc(), older], rows);
    expect(line.typed).toBe("24.9");
    expect(line.workedOut).toStartWith("26.3 kg/m² · visit of ");
    expect(latestVisitBmi([enc({ status: "entered_in_error" }), older], rows)?.visit.id).toBe("e0");
    expect(bmiLineForExport(null, [], [])).toEqual({
      typed: "not entered",
      workedOut: "needs height and weight in one visit",
    });
  });
});

describe("units (Q74)", () => {
  const height = (valueNum: number, unit: string) =>
    obs({ id: "h", code: "8302-2", codeDisplay: "Body height", text: "Height", valueNum, unit });
  const weight = (valueNum: number, unit: string) =>
    obs({ id: "w", code: "29463-7", codeDisplay: "Body weight", text: "Weight", valueNum, unit });

  test("values show in the viewer's units; without a system, as entered", () => {
    expect(formatObservationValue(weight(179.7, "[lb_av]"))).toBe("179.7 lb");
    expect(formatObservationValue(weight(179.7, "[lb_av]"), "metric")).toBe("81.5 kg");
    expect(formatObservationValue(height(170, "cm"), "us")).toBe("5 ft 6.9 in");
    expect(formatObservationValue(obs({ valueNum: 38.5 }), "us")).toBe("101.3 °F");
    expect(formatObservationValue(bp(128, 82), "us")).toBe("128/82 mmHg");
    expect(vitalsSummary([obs({ valueNum: 98.6, unit: "[degF]" })], "metric")).toBe("Temp 37 °C");
  });

  test("a US form starts in lb, ft/in and °F and stores what was typed", () => {
    const d = emptyVitalsDraft("us");
    expect(d.fields.weight.unit).toBe("[lb_av]");
    expect(d.fields.temperature.unit).toBe("[degF]");
    expect(d.fields.height).toEqual({ unit: "ft_in", value: "", feet: "", inches: "" });
    expect(d.fields.heart_rate.unit).toBe("/min");
    d.fields.height.feet = "5";
    d.fields.height.inches = "9";
    d.fields.weight.value = "180";
    const r = buildVitalsItems(d, { effectiveAt: AT });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.map((i) => [i.code, i.valueNum, i.unit])).toEqual([
      ["8302-2", 69, "[in_i]"],
      ["29463-7", 180, "[lb_av]"],
    ]);
    expect(draftBmi(d)).toBe(26.6);
    expect(emptyVitalsDraft().fields.height.unit).toBe("cm");
  });

  test("feet and inches out of range warn; junk is refused", () => {
    const d = emptyVitalsDraft("us");
    d.fields.height.feet = "9";
    d.fields.height.inches = "2";
    expect(vitalsWarnings(d)).toEqual(["Height"]);
    d.fields.height.inches = "two";
    expect(buildVitalsItems(d, { effectiveAt: AT })).toEqual({ ok: false, error: "Height: enter a number" });
  });

  test("editing starts in the stored unit; switching to ft/in saves inches", () => {
    const row = height(170, "cm");
    const draft = vitalEditDraftOf(row);
    expect(draft).toMatchObject({ value: "170", unit: "cm" });
    expect(buildVitalUpdate(row, draft)).toEqual({ ok: true, value: null });
    expect(buildVitalUpdate(row, { ...draft, unit: "ft_in", value: "", feet: "5", inches: "8" })).toEqual({
      ok: true,
      value: { valueNum: 68, unit: "[in_i]" },
    });
  });

  test("PDF prints the exporter's units with the value as entered beside a converted one", () => {
    const rows = [weight(179.7, "[lb_av]"), height(176, "cm")];
    const [v] = visitsForExport([enc()], rows, "full", "metric");
    expect(v.vitals.find((l) => l.label === "Weight")).toMatchObject({ value: "81.5 kg", entered: "179.7 lb" });
    expect(v.vitals.find((l) => l.label === "Height")).toMatchObject({ value: "176 cm", entered: null });
    const [us] = visitsForExport([enc()], rows, "full", "us");
    expect(us.vitals.find((l) => l.label === "Height")).toMatchObject({ value: "5 ft 9.3 in", entered: "176 cm" });
  });
});

describe("prescriptions in the visit summary and the PDF (Q125)", () => {
  test("the visit's line counts its prescriptions", () => {
    expect(visitSummaryLine({ recordedBy: "Dr Made-up", vitals: "", labCount: 2, noteCount: 1, rxCount: 1 })).toBe(
      "Dr Made-up · No vitals · 2 lab results · 1 note · 1 prescription",
    );
    expect(visitSummaryLine({ recordedBy: null, vitals: "BP 120/80", labCount: 0, noteCount: 0, rxCount: 3 })).toBe(
      "BP 120/80 · 0 lab results · 0 notes · 3 prescriptions",
    );
  });

  test("split: under a printed visit, else the rest; no visits printed: all the rest", () => {
    const a = { id: "a", encounterId: "v1" };
    const b = { id: "b", encounterId: null };
    const c = { id: "c", encounterId: "v-removed" };
    const split = splitPrescriptionsForExport([a, b, c], new Set(["v1"]));
    expect(split.byVisit.get("v1")).toEqual([a]);
    expect(split.rest).toEqual([b, c]);
    expect(splitPrescriptionsForExport([a, b], null).rest).toEqual([a, b]);
  });
});
