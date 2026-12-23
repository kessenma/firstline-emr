// The formatter and the plural rules behind the facade.
import { describe, expect, test } from "bun:test";
import {
  fillPlain,
  formatParts,
  hasIcuChoice,
  parseMessage,
  placeholdersOf,
  plainPlaceholdersOf,
} from "./engine";
import { PLURAL_CATEGORIES, pluralCategory } from "./pluralRules";

const format = (message: string, values: Record<string, unknown>, lang = "en") =>
  formatParts(parseMessage(message), values, {
    pluralCategory: (n) => pluralCategory(lang, n),
    show: (v) => String(v),
    showCount: (n) => String(n),
  });

describe("plural rules", () => {
  test("equal to Intl.PluralRules for en, ar, de over 0 to 1200", () => {
    for (const lang of ["en", "ar", "de"]) {
      const real = new Intl.PluralRules(lang);
      const wrong: string[] = [];
      for (let n = 0; n <= 1200; n++) {
        if (pluralCategory(lang, n) !== real.select(n)) wrong.push(`${lang} ${n}`);
      }
      expect(wrong).toEqual([]);
    }
  });

  test("equal for decimals and negative numbers too", () => {
    const samples = [0.5, 1.5, 2.5, 3.5, 11.5, 100.5, -1, -2, -3, -11, -100, -1.5, 1e6, 1000000.5];
    for (const lang of ["en", "ar", "de"]) {
      const real = new Intl.PluralRules(lang);
      for (const n of samples) expect(`${lang} ${n} ${pluralCategory(lang, n)}`).toBe(`${lang} ${n} ${real.select(n)}`);
    }
  });

  test("a region does not change the rule; the listed categories are the ones in use", () => {
    expect(pluralCategory("ar-EG", 3)).toBe("few");
    expect(pluralCategory("de-AT", 1)).toBe("one");
    for (const lang of ["en", "ar", "de"]) {
      const seen = new Set<string>();
      for (let n = 0; n <= 200; n++) seen.add(pluralCategory(lang, n));
      seen.add(pluralCategory(lang, 1.5));
      expect([...seen].sort()).toEqual([...PLURAL_CATEGORIES[lang]].sort());
    }
  });
});

describe("message formatter", () => {
  test("values, and a missing value stays visible", () => {
    expect(format("Hello {name}", { name: "Amira" })).toBe("Hello Amira");
    expect(format("Hello { name }", { name: "Amira" })).toBe("Hello Amira");
    expect(format("Hello {name}", {})).toBe("Hello {name}");
    expect(format("{a}{b}", { a: 1, b: 2 })).toBe("12");
  });

  test("plural: the six Arabic forms, exact matches, offset, the count for #", () => {
    const ar = "{count, plural, zero {لا مرضى} one {مريض واحد} two {مريضان} few {# مرضى} many {# مريضًا} other {# مريض}}";
    const got = [0, 1, 2, 3, 11, 100, 102, 103].map((count) => format(ar, { count }, "ar"));
    expect(got).toEqual(["لا مرضى", "مريض واحد", "مريضان", "3 مرضى", "11 مريضًا", "100 مريض", "102 مريض", "103 مرضى"]);
    const en = "{count, plural, =0 {No patients} one {# patient} other {# patients}}";
    expect([0, 1, 2].map((count) => format(en, { count }))).toEqual(["No patients", "1 patient", "2 patients"]);
    expect(format("{n, plural, offset:1 =0 {nobody} one {you and # other} other {you and # others}}", { n: 3 })).toBe("you and 2 others");
    expect(format("{count, plural, one {# Patient} other {# Patienten}}", { count: 1200 }, "de")).toBe("1200 Patienten");
  });

  test("a plural without a usable number takes the other form and shows the gap", () => {
    expect(format("{count, plural, one {# patient} other {# patients}}", {})).toBe("# patients");
  });

  test("select, nested in a plural", () => {
    const m = "{kind, select, rx {Prescription} order {Medication order} other {Item}}";
    expect(format(m, { kind: "rx" })).toBe("Prescription");
    expect(format(m, { kind: "x" })).toBe("Item");
    const nested = "{count, plural, one {{kind, select, rx {# prescription} other {# item}}} other {# items}}";
    expect(format(nested, { count: 1, kind: "rx" })).toBe("1 prescription");
    expect(format(nested, { count: 4, kind: "rx" })).toBe("4 items");
  });

  test("quoting as in ICU", () => {
    expect(format("Don't stop", {})).toBe("Don't stop");
    expect(format("It''s", {})).toBe("It's");
    expect(format("Use '{name}' as written", { name: "x" })).toBe("Use {name} as written");
    expect(format("{count, plural, other {'#' is # }}", { count: 5 })).toBe("# is 5 ");
    expect(format("# outside a plural", {})).toBe("# outside a plural");
  });

  test("what the feature does not use does not parse", () => {
    const bad = [
      "{n, number}",
      "{d, date, short}",
      "{t, time}",
      "{n, selectordinal, one {#st} other {#th}}",
      "{count, plural, one {# patient}}", // no "other"
      "{count, plural, other {a} other {b}}",
      "{open",
      "close}",
      "{}",
      "{a, select, }",
      "x".repeat(20001),
    ];
    for (const m of bad) expect(() => parseMessage(m)).toThrow(SyntaxError);
  });

  test("placeholders of a translation and of a plain source", () => {
    expect(placeholdersOf(parseMessage("{count, plural, one {{name} has # dose} other {# doses for {name}}} {unit}"))).toEqual(["count", "name", "unit"]);
    expect(plainPlaceholdersOf("Dose: {dose} {unit}, {dose}")).toEqual(["dose", "unit"]);
    expect(hasIcuChoice("Hello {name}, welcome")).toBe(false);
    expect(hasIcuChoice("{count, plural, one {a} other {b}}")).toBe(true);
  });

  test("plain fill leaves English exactly as written", () => {
    const odd = "It''s '{here}' {name} {missing} #1 <b> { x } \\n";
    expect(fillPlain(odd, undefined, String)).toBe(odd);
    expect(fillPlain(odd, { name: "A" }, String)).toBe("It''s '{here}' A {missing} #1 <b> { x } \\n");
  });
});
