import { describe, expect, test } from "bun:test";
import { createI18n } from "../i18n";
import { TYPED_NUMBER_HELP, readTypedNumber, typedNumberHelp } from "./typedNumber";
import { parseMeasureNumber, readMeasureEntry, readTypedMeasures } from "./units";

// Typed clinical numbers go through the one strict reader of the i18n facade (plan D8).
// A decimal comma and Arabic digits are read; a number that could be 2.5 or 2500 is refused.

describe("readTypedNumber", () => {
  test("reads a decimal point, a decimal comma and Arabic digits alike", () => {
    expect(readTypedNumber("2.5")).toEqual({ ok: true, value: 2.5 });
    expect(readTypedNumber("2,5")).toEqual({ ok: true, value: 2.5 });
    expect(readTypedNumber("\u0662\u066b\u0665")).toEqual({ ok: true, value: 2.5 });
    expect(readTypedNumber(" 72 ")).toEqual({ ok: true, value: 72 });
    expect(readTypedNumber("")).toEqual({ ok: true, value: null });
  });

  test("refuses what could be read two ways, and says why", () => {
    expect(readTypedNumber("2,500")).toEqual({ ok: false, reason: "ambiguous" });
    expect(readTypedNumber("2.500")).toEqual({ ok: false, reason: "ambiguous" });
    expect(readTypedNumber("1,234.5")).toEqual({ ok: false, reason: "grouping" });
    expect(readTypedNumber("2,5 mg")).toEqual({ ok: false, reason: "not-a-number" });
    expect(readTypedNumber("\uff12\uff0e\uff15")).toEqual({ ok: false, reason: "not-a-number" });
  });
});

describe("typedNumberHelp", () => {
  test("one sentence that says what to type; the examples are values, not words", () => {
    expect(TYPED_NUMBER_HELP.message).toBe(
      "{label}: type a plain number, such as {decimal} or {whole}, without units or thousands separators.",
    );
    expect(typedNumberHelp("Weight")).toBe(
      "Weight: type a plain number, such as 2.5 or 2500, without units or thousands separators.",
    );
  });

  test("a reader gets the sentence through its own translator", () => {
    const de = createI18n("de", {
      [TYPED_NUMBER_HELP.message]: "{label}: Geben Sie eine einfache Zahl ein, etwa {decimal} oder {whole}.",
    });
    expect(typedNumberHelp("Gewicht", de)).toContain("2.5");
    expect(typedNumberHelp("Gewicht", de)).toContain("2500");
    expect(typedNumberHelp("Gewicht", de)).toContain("Geben Sie");
  });
});

describe("parseMeasureNumber goes through the strict reader", () => {
  test("numbers read before are read the same", () => {
    for (const [typed, value] of [["2.5", 2.5], ["2", 2], ["36,8", 36.8], ["0.5", 0.5], [".5", 0.5], ["5.", 5], ["120", 120], ["1.25", 1.25], [" 80 ", 80], ["0012", 12]] as const) {
      expect(parseMeasureNumber(typed)).toBe(value);
    }
    expect(parseMeasureNumber("")).toBeNull();
  });

  test("Arabic digits are read; a number that could be 2.5 or 2500 is not", () => {
    expect(parseMeasureNumber("\u0663\u0667\u066b\u0662")).toBe(37.2);
    expect(Number.isNaN(parseMeasureNumber("2,500"))).toBe(true);
    expect(Number.isNaN(parseMeasureNumber("2.500"))).toBe(true);
  });
});

describe("readMeasureEntry refuses an unclear number with the help sentence", () => {
  test("2,500 and 2.500 are refused, not stored as 2.5", () => {
    expect(readMeasureEntry({ unit: "kg", value: "2,500" }, "Weight")).toEqual({
      ok: false,
      error: "Weight: type a plain number, such as 2.5 or 2500, without units or thousands separators.",
    });
    expect(readMeasureEntry({ unit: "kg", value: "2.500" }, "Weight").ok).toBe(false);
    expect(readMeasureEntry({ unit: "ft_in", value: "", feet: "5", inches: "1,500" }, "Height").ok).toBe(false);
  });

  test("Arabic digits and a decimal comma are read", () => {
    expect(readMeasureEntry({ unit: "kg", value: "\u0667\u0665\u066b\u0665" }, "Weight")).toEqual({ ok: true, value: 75.5, unit: "kg" });
    expect(readMeasureEntry({ unit: "Cel", value: "37,2" }, "Temperature")).toEqual({ ok: true, value: 37.2, unit: "Cel" });
  });

  test("what was refused before keeps its sentence", () => {
    expect(readMeasureEntry({ unit: "kg", value: "abc" }, "Weight")).toEqual({ ok: false, error: "Weight: enter a number" });
    expect(readMeasureEntry({ unit: "kg", value: "0" }, "Weight")).toEqual({ ok: false, error: "Weight: enter a number above zero" });
  });

  test("a reader's translator gives the sentences in its language", () => {
    const de = createI18n("de", {
      "{label}: enter a number": "{label}: Zahl eingeben",
      [TYPED_NUMBER_HELP.message]: "{label}: einfache Zahl wie {decimal} oder {whole}",
    });
    expect(readMeasureEntry({ unit: "kg", value: "abc" }, "Gewicht", de)).toEqual({ ok: false, error: expect.stringContaining("Zahl eingeben") });
    expect(readMeasureEntry({ unit: "kg", value: "2,500" }, "Gewicht", de)).toEqual({ ok: false, error: expect.stringContaining("einfache Zahl") });
  });
});

describe("readTypedMeasures (a value sent as text to the server)", () => {
  test("2,500 is refused instead of stored as 2.5", () => {
    expect(readTypedMeasures({ weightValue: "2,500", weightUnit: "kg" }).ok).toBe(false);
    expect(readTypedMeasures({ weightValue: "75,5", weightUnit: "kg" })).toEqual({ ok: true, value: { weightValue: 75.5, weightUnit: "kg" } });
    expect(readTypedMeasures({ weightValue: 75.5, weightUnit: "kg" })).toEqual({ ok: true, value: { weightValue: 75.5, weightUnit: "kg" } });
  });
});
