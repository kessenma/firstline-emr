// packages/shared/src/i18n/numbers.cases.ts
//
// The table `parseClinicalNumber` is held to: what a person might type into a dose, weight
// or lab field, and what the app understands. A number is the value read; a word is the
// refusal. The test runs every row; docs/features/languages/testing.md prints the same rows.
import type { ClinicalNumberRefusal } from "./numbers";

export type NumberCase = readonly [typed: string, read: number | null | ClinicalNumberRefusal, note: string];

export const CLINICAL_NUMBER_CASES: readonly NumberCase[] = [
  // The plan's cases
  ["1.5", 1.5, "point"],
  ["1,5", 1.5, "comma (German keyboard)"],
  ["\u0661\u066b\u0665", 1.5, "Arabic-Indic digits, Arabic decimal mark"],
  ["\u06f1\u066b\u06f5", 1.5, "Persian digits, Arabic decimal mark"],
  ["1.500", "ambiguous", "1.5 or 1500"],
  ["1,500", "ambiguous", "1.5 or 1500"],
  ["1.5.2", "not-a-number", "two points"],
  ["abc", "not-a-number", "letters"],
  ["", null, "empty"],
  ["   ", null, "spaces only"],
  // Sign
  ["-2.5", -2.5, "negative (a base excess, a temperature)"],
  ["\u22122.5", -2.5, "minus sign U+2212"],
  ["+5", 5, "leading plus"],
  ["-0", 0, "minus zero is zero"],
  ["--5", "not-a-number", "two signs"],
  ["5-", "not-a-number", "sign at the end"],
  ["- 5", "not-a-number", "space after the sign"],
  ["-", "not-a-number", "a sign alone"],
  // Spaces
  [" 7.25 ", 7.25, "spaces around"],
  ["\u00a07.25\u2009", 7.25, "no-break and thin space around"],
  ["1 000", "grouping", "space as thousands"],
  ["1\u2009000", "grouping", "thin space as thousands"],
  ["1\u202f000", "grouping", "narrow no-break space as thousands"],
  ["1 5", "not-a-number", "two numbers"],
  // Shapes of a decimal
  [".5", 0.5, "no leading zero"],
  ["5.", 5, "point at the end (still typing)"],
  [",5", 0.5, "comma, no leading zero"],
  ["5,", 5, "comma at the end"],
  ["0,5", 0.5, "comma"],
  ["0.125", 0.125, "three decimals after a zero: only one reading"],
  ["0,125", 0.125, "the same with a comma"],
  ["1.50", 1.5, "two decimals"],
  ["1.5000", 1.5, "four decimals"],
  ["1234.500", 1234.5, "four digits before: not a way to group"],
  ["12.500", "ambiguous", "12.5 or 12500"],
  ["123,456", "ambiguous", "123.456 or 123456"],
  ["-1.500", "ambiguous", "-1.5 or -1500"],
  ["007", 7, "leading zeros"],
  [".", "not-a-number", "a point alone"],
  // Grouping
  ["1,234.5", "grouping", "English grouping"],
  ["1.234,5", "grouping", "German grouping"],
  ["1.234.567", "grouping", "two groups"],
  ["1'000", "grouping", "Swiss grouping"],
  ["\u0661\u066c\u0665\u0660\u0660", "grouping", "Arabic thousands mark"],
  ["1\u066c500", "grouping", "Arabic thousands mark, Latin digits"],
  // Scripts
  ["\u0661\u0662\u0663", 123, "Arabic-Indic digits"],
  ["\u06f1\u06f2\u06f3", 123, "Persian digits"],
  ["1\u066b5", 1.5, "Latin digits, Arabic decimal mark"],
  ["\u0661.\u0665", 1.5, "Arabic-Indic digits, point"],
  ["\u0661\u066b\u0665\u0660\u0660", 1.5, "Arabic decimal mark is never a thousand"],
  ["\u0661.\u0665\u0660\u0660", "ambiguous", "Arabic-Indic digits with a point: 1.5 or 1500"],
  ["\u06612", "mixed-digits", "Arabic-Indic and Latin"],
  ["1\u06f2", "mixed-digits", "Latin and Persian"],
  ["\u0661\u06f2", "mixed-digits", "Arabic-Indic and Persian"],
  ["\uff11\uff0e\uff15", "not-a-number", "full-width digits"],
  ["\u0967\u0968", "not-a-number", "Devanagari digits"],
  // Not a plain number
  ["1e3", "not-a-number", "exponent"],
  ["5 mg", "not-a-number", "a unit"],
  ["5mg", "not-a-number", "a unit, no space"],
  ["1/2", "not-a-number", "a fraction"],
  ["0x10", "not-a-number", "hexadecimal"],
  ["Infinity", "not-a-number", "a word"],
  ["NaN", "not-a-number", "a word"],
  ["1.5 ", 1.5, "space at the end"],
  ["\u20661.5\u2069", 1.5, "copied from an Arabic screen, with direction marks"],
  ["\u200f\u0661\u066b\u0665", 1.5, "right-to-left mark in front"],
  // Length
  ["123456789012345", 123456789012345, "15 digits"],
  ["1234567890123456", "too-long", "16 digits cannot be held exactly"],
  ["0.1234567890123456789", "too-long", "19 decimals"],
  ["0.100000000000000000000", 0.1, "trailing zeros do not count"],
  ["9".repeat(60), "too-long", "60 digits"],
  ["1" + "0".repeat(400), "too-long", "401 characters"],
];
