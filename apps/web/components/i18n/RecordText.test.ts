// apps/web/components/i18n/RecordText.test.ts
import { describe, expect, test } from "bun:test";
import { recordLineDir } from "./RecordText";

const LRI = "\u2066";
const FSI = "\u2068";
const PDI = "\u2069";
const held = (s: string) => `${LRI}${s}${PDI}`;

describe("the direction of a record line for a right-to-left reader", () => {
  test("a line that is only a value reads left to right", () => {
    expect(recordLineDir("Ketamine 163 mg IV")).toBe("ltr");
    expect(recordLineDir(held("Ketamine 163 mg IV"))).toBe("ltr");
    expect(recordLineDir("02:05")).toBe("ltr");
    expect(recordLineDir("")).toBe("ltr");
  });

  test("a dose line with Arabic words after the dose reads right to left, the dose held", () => {
    expect(recordLineDir(`${held("Ketamine 163 mg IV")} · طلبها شفهيًا ${held("Dr. Omar Khalil")}`)).toBe("rtl");
  });

  test("an Arabic sentence with values in it reads right to left", () => {
    expect(recordLineDir(`جولة: النبض ${held("84")} · ${held(`SpO2 ${held("98")}`)}`)).toBe("rtl");
    expect(recordLineDir(`02:08 السوائل المعطاة ${held("500 ml")}`)).toBe("rtl");
  });

  test("values held inside values are skipped whole", () => {
    expect(recordLineDir(`${FSI}SpO2 ${held("98")}${PDI} · يستجيب للصوت: نعم`)).toBe("rtl");
  });

  test("an English line reads left to right", () => {
    expect(recordLineDir("Round: pulse 84 · BP 128/82")).toBe("ltr");
  });
});
