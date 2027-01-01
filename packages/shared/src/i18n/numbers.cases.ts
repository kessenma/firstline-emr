// packages/shared/src/i18n/numbers.cases.ts
//
// The table the one typed-number reader (`readTypedNumber`, visits/typedNumber.ts) is held
// to: what a person might type into a dose, weight or lab field, and what the app
// understands. A number is the value read; a word is the refusal: "unclear" (it looks like a
// number but can't be read for sure: the help sentence) or "not-a-number" (the field's own
// sentence). The rows came with the languages branch's parser; where main's reader answers
// otherwise, main's answer is written (marked "main:").

export type NumberCase = readonly [typed: string, read: number | null | "unclear" | "not-a-number", note: string];

export const CLINICAL_NUMBER_CASES: readonly NumberCase[] = [
  // The plan's cases
  ["1.5", 1.5, "point"],
  ["1,5", 1.5, "comma (German keyboard)"],
  ["\u0661\u066b\u0665", 1.5, "Arabic-Indic digits, Arabic decimal mark"],
  ["\u06f1\u066b\u06f5", 1.5, "Persian digits, Arabic decimal mark"],
  ["1.500", "unclear", "1.5 or 1500"],
  ["1,500", "unclear", "1.5 or 1500"],
  ["1.5.2", "unclear", "two points (main: unclear)"],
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
  ["- 5", "unclear", "space after the sign (main: unclear)"],
  ["-", "not-a-number", "a sign alone"],
  // Spaces
  [" 7.25 ", 7.25, "spaces around"],
  ["\u00a07.25\u2009", 7.25, "no-break and thin space around"],
  ["1 000", "unclear", "space as thousands"],
  ["1\u2009000", "not-a-number", "thin space as thousands (main: not a number)"],
  ["1\u202f000", "not-a-number", "narrow no-break space as thousands (main: not a number)"],
  ["1 5", "unclear", "two numbers (main: unclear)"],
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
  ["12.500", "unclear", "12.5 or 12500"],
  ["123,456", "unclear", "123.456 or 123456"],
  ["-1.500", "unclear", "-1.5 or -1500"],
  ["007", 7, "leading zeros"],
  [".", "not-a-number", "a point alone"],
  // Grouping
  ["1,234.5", "unclear", "English grouping"],
  ["1.234,5", "unclear", "German grouping"],
  ["1.234.567", "unclear", "two groups"],
  ["1'000", "unclear", "Swiss grouping"],
  ["\u0661\u066c\u0665\u0660\u0660", "unclear", "Arabic thousands mark"],
  ["1\u066c500", "unclear", "Arabic thousands mark, Latin digits"],
  // Scripts
  ["\u0661\u0662\u0663", 123, "Arabic-Indic digits"],
  ["\u06f1\u06f2\u06f3", 123, "Persian digits"],
  ["1\u066b5", 1.5, "Latin digits, Arabic decimal mark"],
  ["\u0661.\u0665", 1.5, "Arabic-Indic digits, point"],
  ["\u0661\u066b\u0665\u0660\u0660", 1.5, "Arabic decimal mark is never a thousand"],
  ["\u0661.\u0665\u0660\u0660", "unclear", "Arabic-Indic digits with a point: 1.5 or 1500"],
  ["\u06612", "unclear", "Arabic-Indic and Latin"],
  ["1\u06f2", "unclear", "Latin and Persian"],
  ["\u0661\u06f2", "unclear", "Arabic-Indic and Persian"],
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
  ["1234567890123456", "unclear", "16 digits cannot be held exactly"],
  ["0.1234567890123456789", "unclear", "19 decimals"],
  ["0.100000000000000000000", "unclear", "22 digits (main: trailing zeros count)"],
  ["9".repeat(60), "unclear", "60 digits"],
  ["1" + "0".repeat(400), "unclear", "401 characters"],
];
