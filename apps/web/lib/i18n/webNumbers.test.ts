// apps/web/lib/i18n/webNumbers.test.ts
//
// Clinical numbers on the web follow the person's number format (README D21); the edit
// forms are filled with the plain form, so saving an untouched form is never refused.
import { afterEach, describe, expect, test } from "bun:test";
import { createI18n, setActiveI18n } from "@firstline/shared/i18n";
import { displayMeasure, type ObservationRow } from "@firstline/shared/visits";
import { formatNumber, formatObservationValue, vitalEditDraftOf } from "@/components/patient-chart/visits/visitsHelpers";

afterEach(() => setActiveI18n(null));

const temp = {
  id: "o1", patientId: "p1", encounterId: "e1", category: "vital_signs", codeSystem: "http://loinc.org", code: "8310-5",
  codeDisplay: "Body temperature", text: "Temperature", valueNum: 36.8, unit: "Cel", valueText: null, components: null,
  referenceRangeText: null, effectiveAt: "2026-03-04T14:05:00.000Z", status: "final",
} as unknown as ObservationRow;

describe("a clinical number on the web", () => {
  test("decimal point by default, as before", () => {
    expect(formatNumber(36.8)).toBe("36.8");
    expect(formatNumber(1.234)).toBe("1.23");
    expect(formatObservationValue(temp)).toBe("36.8 °C");
  });

  test("decimal comma and Arabic-Indic digits when the person chose them", () => {
    setActiveI18n(createI18n("en", null, { number: "comma" }));
    expect(formatNumber(36.8)).toBe("36,8");
    expect(formatObservationValue(temp)).toBe("36,8 °C");
    setActiveI18n(createI18n("ar", null, { number: "arabic" }));
    expect(formatNumber(36.8)).toBe("٣٦٫٨");
  });

  test("an edit form starts from the plain number, whatever the format", () => {
    setActiveI18n(createI18n("de", null, { number: "comma" }));
    expect(vitalEditDraftOf(temp).value).toBe("36.8");
  });

  test("a measure shown in another system follows the format too", () => {
    setActiveI18n(createI18n("en", null, { number: "comma" }));
    expect(displayMeasure(36.8, "Cel", "metric")?.text).toBe("36,8 °C");
    expect(displayMeasure(170.2, "cm", "us")?.text).toBe("5 ft 7 in");
    expect(displayMeasure(81.5, "kg", "metric")?.original).toBe("81,5 kg");
    setActiveI18n(createI18n("ar", null, { number: "arabic" }));
    expect(displayMeasure(81.5, "kg", "metric")?.text).toBe("٨١٫٥ kg");
    // the number underneath is never changed
    expect(displayMeasure(81.5, "kg", "metric")?.value).toBe(81.5);
  });
});
