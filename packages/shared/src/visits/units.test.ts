import { describe, expect, test } from "bun:test";
import {
  CM_PER_IN,
  DEFAULT_UNIT_SYSTEM,
  ENTRY_UNITS,
  FEET_INCHES,
  KG_PER_LB,
  VITAL_SIGNS,
  convertMeasure,
  displayMeasure,
  displayUnitFor,
  emptyMeasureEntry,
  entryUnitFor,
  entryUnitLabel,
  feetInchesToInches,
  formatFeetInches,
  formatMeasureAsEntered,
  isUnitSystem,
  measureEntryOf,
  measureKindOf,
  parseMeasureNumber,
  readMeasureEntry,
  readTypedMeasures,
  roundTo,
  splitFeetInches,
  switchEntryUnit,
  unitSystemOfUnit,
  unitSystemOr,
} from "./index";

describe("unit system", () => {
  test("metric by default; only metric and us are systems", () => {
    expect(DEFAULT_UNIT_SYSTEM).toBe("metric");
    expect(isUnitSystem("us")).toBe(true);
    expect(isUnitSystem("imperial")).toBe(false);
    expect(unitSystemOr(undefined)).toBe("metric");
    expect(unitSystemOr("US")).toBe("metric");
    expect(unitSystemOr("us")).toBe("us");
  });

  test("every vital-sign unit choice for height, weight and temperature is known here", () => {
    for (const key of ["height", "weight", "temperature"] as const) {
      for (const u of VITAL_SIGNS[key].units) expect(measureKindOf(u.ucum)).toBe(key);
    }
    expect(measureKindOf("mm[Hg]")).toBeNull();
    expect(measureKindOf(null)).toBeNull();
    expect(unitSystemOfUnit("[lb_av]")).toBe("us");
    expect(unitSystemOfUnit("Cel")).toBe("metric");
  });
});

describe("conversion (exact factors)", () => {
  test("factors are the defined ones", () => {
    expect(KG_PER_LB).toBe(0.45359237);
    expect(CM_PER_IN).toBe(2.54);
  });

  test("weight, height and temperature both ways", () => {
    expect(convertMeasure(1, "[lb_av]", "kg")).toBe(0.45359237);
    expect(convertMeasure(100, "kg", "[lb_av]")).toBeCloseTo(220.462262, 6);
    expect(convertMeasure(1, "[in_i]", "cm")).toBe(2.54);
    expect(convertMeasure(1, "[ft_i]", "[in_i]")).toBeCloseTo(12, 10);
    expect(convertMeasure(1.7, "m", "cm")).toBeCloseTo(170, 10);
    expect(convertMeasure(500, "g", "kg")).toBe(0.5);
    expect(convertMeasure(37, "Cel", "[degF]")).toBeCloseTo(98.6, 10);
    expect(convertMeasure(212, "[degF]", "Cel")).toBeCloseTo(100, 10);
    expect(convertMeasure(-40, "Cel", "[degF]")).toBeCloseTo(-40, 10);
  });

  test("round trips come back to the start", () => {
    for (const v of [0.5, 36.6, 81.5, 170, 250]) {
      expect(convertMeasure(convertMeasure(v, "kg", "[lb_av]")!, "[lb_av]", "kg")).toBeCloseTo(v, 10);
      expect(convertMeasure(convertMeasure(v, "cm", "[in_i]")!, "[in_i]", "cm")).toBeCloseTo(v, 10);
      expect(convertMeasure(convertMeasure(v, "Cel", "[degF]")!, "[degF]", "Cel")).toBeCloseTo(v, 10);
    }
  });

  test("refuses different kinds, unknown units and non-numbers", () => {
    expect(convertMeasure(10, "kg", "cm")).toBeNull();
    expect(convertMeasure(10, "kg", "stone")).toBeNull();
    expect(convertMeasure(Number.NaN, "kg", "[lb_av]")).toBeNull();
  });
});

describe("rounding", () => {
  test("half away from zero without float slips", () => {
    expect(roundTo(1.005, 2)).toBe(1.01);
    expect(roundTo(2.45, 1)).toBe(2.5);
    expect(roundTo(-2.45, 1)).toBe(-2.5);
    expect(roundTo(81.64656, 1)).toBe(81.6);
  });

  test("feet and inches: whole feet, inches to one decimal, 12 in carries", () => {
    expect(splitFeetInches(67)).toEqual({ feet: 5, inches: 7 });
    expect(splitFeetInches(66.93)).toEqual({ feet: 5, inches: 6.9 });
    expect(splitFeetInches(71.97)).toEqual({ feet: 6, inches: 0 });
    expect(formatFeetInches(67)).toBe("5 ft 7 in");
    expect(formatFeetInches(67.5)).toBe("5 ft 7.5 in");
    expect(formatFeetInches(72)).toBe("6 ft 0 in");
    expect(formatFeetInches(10)).toBe("10 in");
    expect(feetInchesToInches(5, 7.25)).toBe(67.25);
  });
});

describe("displayMeasure: the viewer's units", () => {
  test("a value in the viewer's own unit keeps its digits and isn't marked converted", () => {
    expect(displayMeasure(81.55, "kg", "metric")).toMatchObject({ text: "81.55 kg", converted: false });
    expect(displayMeasure(37.25, "Cel", "metric")).toMatchObject({ text: "37.25 °C", converted: false });
    expect(displayMeasure(179.7, "[lb_av]", "us")).toMatchObject({ text: "179.7 lb", converted: false });
  });

  test("US heights read as feet and inches, even when typed in inches", () => {
    expect(displayMeasure(67, "[in_i]", "us")).toEqual({
      text: "5 ft 7 in",
      converted: false,
      original: "67 in",
      value: 67,
      unit: "[in_i]",
    });
  });

  test("other units are converted to one decimal, with the original kept", () => {
    expect(displayMeasure(179.7, "[lb_av]", "metric")).toEqual({
      text: "81.5 kg",
      converted: true,
      original: "179.7 lb",
      value: 81.5,
      unit: "kg",
    });
    expect(displayMeasure(170, "cm", "us")).toMatchObject({ text: "5 ft 6.9 in", converted: true, original: "170 cm" });
    expect(displayMeasure(67, "[in_i]", "metric")).toMatchObject({ text: "170.2 cm", converted: true });
    expect(displayMeasure(98.6, "[degF]", "metric")).toMatchObject({ text: "37 °C", converted: true, original: "98.6 °F" });
    expect(displayMeasure(38.5, "Cel", "us")).toMatchObject({ text: "101.3 °F", converted: true });
    expect(displayMeasure(1.7, "m", "metric")).toMatchObject({ text: "1.7 m", converted: false });
  });

  test("units it doesn't convert give null", () => {
    expect(displayMeasure(120, "mm[Hg]", "us")).toBeNull();
    expect(displayMeasure(120, null, "us")).toBeNull();
  });

  test("as entered: up to two decimals", () => {
    expect(formatMeasureAsEntered(36.666, "Cel")).toBe("36.67 °C");
  });
});

describe("entry toggles", () => {
  test("fields start in the person's preference; height on US is feet and inches", () => {
    expect(entryUnitFor("height", "metric")).toBe("cm");
    expect(entryUnitFor("height", "us")).toBe(FEET_INCHES);
    expect(entryUnitFor("weight", "us")).toBe("[lb_av]");
    expect(entryUnitFor("temperature", "us")).toBe("[degF]");
    expect(displayUnitFor("height", "us")).toBe("[in_i]");
    expect(emptyMeasureEntry("height", "us")).toEqual({ unit: FEET_INCHES, value: "", feet: "", inches: "" });
    expect(ENTRY_UNITS.height.map(entryUnitLabel)).toEqual(["cm", "ft/in", "in"]);
  });

  test("parse: comma decimals, empty is null, words are NaN", () => {
    expect(parseMeasureNumber("36,8")).toBe(36.8);
    expect(parseMeasureNumber("  ")).toBeNull();
    expect(Number.isNaN(parseMeasureNumber("tall") as number)).toBe(true);
  });

  test("read: stored as entered; feet and inches become total inches", () => {
    expect(readMeasureEntry({ unit: "[lb_av]", value: "179.7" }, "Weight")).toEqual({ ok: true, value: 179.7, unit: "[lb_av]" });
    expect(readMeasureEntry({ unit: FEET_INCHES, value: "", feet: "5", inches: "7" }, "Height")).toEqual({
      ok: true,
      value: 67,
      unit: "[in_i]",
    });
    expect(readMeasureEntry({ unit: FEET_INCHES, value: "", feet: "6", inches: "" }, "Height")).toMatchObject({ value: 72 });
    expect(readMeasureEntry({ unit: FEET_INCHES, value: "", feet: "", inches: "" }, "Height")).toMatchObject({ value: null });
    expect(readMeasureEntry({ unit: "kg", value: "" }, "Weight")).toEqual({ ok: true, value: null, unit: "kg" });
    expect(readMeasureEntry({ unit: "kg", value: "-1" }, "Weight")).toEqual({ ok: false, error: "Weight: enter a number above zero" });
    expect(readMeasureEntry({ unit: FEET_INCHES, value: "", feet: "five", inches: "" }, "Height")).toEqual({
      ok: false,
      error: "Height: enter a number",
    });
  });

  test("flipping the toggle converts what was typed (the converter)", () => {
    expect(switchEntryUnit({ unit: "[lb_av]", value: "180" }, "kg")).toMatchObject({ unit: "kg", value: "81.6" });
    expect(switchEntryUnit({ unit: "kg", value: "81.6" }, "[lb_av]")).toMatchObject({ unit: "[lb_av]", value: "179.9" });
    expect(switchEntryUnit({ unit: "Cel", value: "37" }, "[degF]")).toMatchObject({ unit: "[degF]", value: "98.6" });
    expect(switchEntryUnit({ unit: "cm", value: "170" }, FEET_INCHES)).toMatchObject({
      unit: FEET_INCHES,
      value: "",
      feet: "5",
      inches: "6.9",
    });
    expect(switchEntryUnit({ unit: FEET_INCHES, value: "", feet: "5", inches: "7.25" }, "[in_i]")).toMatchObject({
      unit: "[in_i]",
      value: "67.25",
    });
    expect(switchEntryUnit({ unit: FEET_INCHES, value: "", feet: "5", inches: "7" }, "cm")).toMatchObject({
      unit: "cm",
      value: "170.2",
    });
  });

  test("flipping straight back restores what was typed; typing in between converts again", () => {
    const kg = switchEntryUnit({ unit: "[lb_av]", value: "150" }, "kg");
    expect(kg.value).toBe("68");
    expect(switchEntryUnit(kg, "[lb_av]")).toEqual({ unit: "[lb_av]", value: "150" });
    expect(switchEntryUnit({ ...kg, value: "70" }, "[lb_av]")).toMatchObject({ unit: "[lb_av]", value: "154.3" });
    const cm = switchEntryUnit({ unit: FEET_INCHES, value: "", feet: "5", inches: "7" }, "cm");
    const inches = switchEntryUnit(cm, "[in_i]");
    expect(inches).toMatchObject({ unit: "[in_i]", value: "67" });
    expect(switchEntryUnit(inches, "cm")).toEqual({ unit: "cm", value: "170.2", previous: undefined } as never);
  });

  test("flipping keeps empty fields empty and text that isn't a number", () => {
    expect(switchEntryUnit({ unit: "kg", value: "" }, "[lb_av]")).toEqual({ unit: "[lb_av]", value: "" });
    expect(switchEntryUnit({ unit: "kg", value: "abc" }, "[lb_av]")).toEqual({ unit: "[lb_av]", value: "abc" });
    const same = { unit: "kg", value: "80" };
    expect(switchEntryUnit(same, "kg")).toBe(same);
  });

  test("edit forms start from the stored value in its own unit", () => {
    expect(measureEntryOf(179.7, "[lb_av]")).toEqual({ unit: "[lb_av]", value: "179.7" });
    expect(measureEntryOf(null, null)).toEqual({ unit: "", value: "" });
  });
});

describe("readTypedMeasures (patient height and weight)", () => {
  test("pairs left out are left alone; empty clears", () => {
    expect(readTypedMeasures({ city: "x" })).toEqual({ ok: true, value: {} });
    expect(readTypedMeasures({ heightValue: "", heightUnit: "cm" })).toEqual({
      ok: true,
      value: { heightValue: null, heightUnit: null },
    });
    expect(readTypedMeasures({ weightValue: null })).toEqual({ ok: true, value: { weightValue: null, weightUnit: null } });
  });

  test("stored as entered, numbers or numeric text", () => {
    expect(readTypedMeasures({ heightValue: 67.25, heightUnit: "[in_i]", weightValue: "81,5", weightUnit: "kg" })).toEqual({
      ok: true,
      value: { heightValue: 67.25, heightUnit: "[in_i]", weightValue: 81.5, weightUnit: "kg" },
    });
  });

  test("refuses bad numbers and units", () => {
    expect(readTypedMeasures({ heightValue: 0, heightUnit: "cm" }).ok).toBe(false);
    expect(readTypedMeasures({ heightValue: "tall", heightUnit: "cm" }).ok).toBe(false);
    expect(readTypedMeasures({ heightValue: 170 }).ok).toBe(false);
    expect(readTypedMeasures({ weightValue: 80, weightUnit: "stone" })).toEqual({
      ok: false,
      error: "weightUnit must be one of kg, [lb_av]",
    });
  });
});
