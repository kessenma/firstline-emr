// packages/shared/src/i18n/numbers.ts
//
// One way to print and one way to read a clinical number, in every language (plan D8):
// Latin digits, a decimal point, no grouping. Nothing here asks the device's formatter.
// These guard doses: when the input is unclear the answer is a refusal, never a guess.
//
// No imports and only erasable TypeScript (the review tool loads this file with plain Node).

/** Most digits a typed number may have: more cannot be held exactly. */
const MAX_DIGITS = 15;
/** Longest input that is looked at. */
const MAX_INPUT = 40;

/** The decimal digits of a finite number, without an exponent: sign, whole part, fraction. */
function digitsOf(n: number): { negative: boolean; whole: string; fraction: string } {
  // 15 significant digits is what a double holds exactly; this also drops float noise
  // (0.1 + 0.2 prints as 0.3).
  let s = Math.abs(n).toPrecision(MAX_DIGITS);
  let exponent = 0;
  const e = s.indexOf("e");
  if (e !== -1) {
    exponent = Number(s.slice(e + 1));
    s = s.slice(0, e);
  }
  let [whole, fraction = ""] = s.split(".");
  if (exponent > 0) {
    const moved = fraction.padEnd(exponent, "0");
    whole += moved.slice(0, exponent);
    fraction = moved.slice(exponent);
  } else if (exponent < 0) {
    const moved = whole.padStart(-exponent + 1, "0");
    fraction = moved.slice(moved.length + exponent) + fraction;
    whole = moved.slice(0, moved.length + exponent);
  }
  return { negative: n < 0, whole: whole.replace(/^0+(?=\d)/, ""), fraction };
}

/** Adds one to a string of decimal digits ("199" becomes "200", "99" becomes "100"). */
function addOne(digits: string): string {
  const out = digits.split("");
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i] === "9") out[i] = "0";
    else {
      out[i] = String(Number(out[i]) + 1);
      return out.join("");
    }
  }
  return "1" + out.join("");
}

/**
 * A clinical number as text: "1.5". Latin digits, a decimal point, a leading zero ("0.5"),
 * no trailing zeros, no grouping, no exponent, the same in every language.
 *
 * Without `maxDecimals` nothing is rounded away. With it, the number is rounded half away
 * from zero to that many decimals (1.005 with 2 gives "1.01"). Not a number gives "".
 */
export function clinicalNumber(n: number, maxDecimals?: number): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "";
  let { negative, whole, fraction } = digitsOf(n);
  if (maxDecimals !== undefined && Number.isFinite(maxDecimals)) {
    const keep = Math.max(0, Math.min(MAX_DIGITS, Math.floor(maxDecimals)));
    if (fraction.length > keep) {
      const roundUp = fraction[keep] >= "5";
      fraction = fraction.slice(0, keep);
      if (roundUp) {
        const all = addOne(whole + fraction);
        whole = all.slice(0, all.length - keep);
        fraction = all.slice(all.length - keep);
      }
    }
  }
  fraction = fraction.replace(/0+$/, "");
  whole = whole.replace(/^0+(?=\d)/, "") || "0";
  const zero = /^0*$/.test(whole) && fraction === "";
  return (negative && !zero ? "-" : "") + whole + (fraction ? "." + fraction : "");
}

/** Why a typed number was refused. */
export type ClinicalNumberRefusal =
  /** Letters, a unit, an exponent, two signs, other digit scripts: not one plain number. */
  | "not-a-number"
  /** One separator followed by exactly three digits: "1.500" could be 1.5 or 1500. */
  | "ambiguous"
  /** Thousands are grouped ("1 000", "1,234.5"). Clinical numbers are typed without grouping. */
  | "grouping"
  /** Digits of two scripts in one number. */
  | "mixed-digits"
  /** More digits than can be held exactly. */
  | "too-long";

export type ParsedClinicalNumber =
  /** `value` is null for an empty field. `text` is what was understood, as `clinicalNumber` prints it. */
  | { ok: true; value: number | null; text: string }
  /** `readings` holds both meanings of an ambiguous input, smaller first, so a screen can ask. */
  | { ok: false; reason: ClinicalNumberRefusal; readings?: number[] };

// Marks that only steer direction (our own isolates among them) carry no meaning in a number.
const DIRECTION_MARKS = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069\ufeff]/g;
const ARABIC_INDIC = /[\u0660-\u0669]/;
const PERSIAN = /[\u06f0-\u06f9]/;
const LATIN = /[0-9]/;
const ARABIC_DECIMAL = "\u066b";
const ARABIC_THOUSANDS = "\u066c";

const refuse = (reason: ClinicalNumberRefusal, readings?: number[]): ParsedClinicalNumber =>
  readings ? { ok: false, reason, readings } : { ok: false, reason };

/**
 * Reads a typed clinical number, strictly.
 *
 * Accepted: Latin, Arabic-Indic or Persian digits (one script per number); one decimal mark
 * (point, comma or the Arabic decimal mark); one leading "+" or "-"; spaces around it.
 * `1,5`, `1.5`, `١٫٥` and `۱٫۵` are all 1.5. Empty is `value: null`.
 *
 * Refused: anything else. In particular one point or comma followed by exactly three digits
 * after a whole part of one to three digits (`1.500`, `12,500`) is refused as ambiguous,
 * with both readings, because it is a decimal to one reader and a thousand to another.
 */
export function parseClinicalNumber(input: string | null | undefined): ParsedClinicalNumber {
  if (input === null || input === undefined) return { ok: true, value: null, text: "" };
  if (typeof input !== "string") return refuse("not-a-number");
  if (input.length > MAX_INPUT * 4) return refuse("too-long");
  let s = input.replace(DIRECTION_MARKS, "").trim();
  if (s === "") return { ok: true, value: null, text: "" };
  if (s.length > MAX_INPUT) return refuse("too-long");

  const scripts = [LATIN, ARABIC_INDIC, PERSIAN].filter((re) => re.test(s)).length;
  if (scripts > 1) return refuse("mixed-digits");
  s = s
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\u2212/g, "-");

  let sign = "";
  if (s[0] === "+" || s[0] === "-") {
    sign = s[0] === "-" ? "-" : "";
    s = s.slice(1);
  }
  if (!/\d/.test(s)) return refuse("not-a-number");

  // Grouped thousands, in any of the usual ways, are refused as such.
  if (/^\d{1,3}(?:[\s'\u2019_\u066c]\d{3})+(?:[.,\u066b]\d*)?$/.test(s)) return refuse("grouping");
  if (/^\d{1,3}(?:[.,]\d{3})+[.,\u066b]\d*$/.test(s) || /^\d{1,3}(?:[.,]\d{3}){2,}$/.test(s)) return refuse("grouping");

  const m = /^(\d*)(?:([.,\u066b])(\d*))?$/.exec(s);
  if (!m) return refuse("not-a-number");
  const whole = m[1];
  const mark = m[2];
  const fraction = m[3] ?? "";
  if (whole === "" && fraction === "") return refuse("not-a-number");

  const wholeDigits = whole.replace(/^0+/, "");
  if (wholeDigits.length + fraction.replace(/0+$/, "").length > MAX_DIGITS) return refuse("too-long");

  if ((mark === "." || mark === ",") && fraction.length === 3 && /^[1-9]\d{0,2}$/.test(whole)) {
    const factor = sign === "-" ? -1 : 1;
    const decimal = factor * Number(`${whole}.${fraction}`);
    const thousand = factor * Number(`${whole}${fraction}`);
    return refuse("ambiguous", decimal < thousand ? [decimal, thousand] : [thousand, decimal]);
  }

  const value = Number(`${sign}${whole || "0"}.${fraction || "0"}`);
  if (!Number.isFinite(value)) return refuse("not-a-number");
  const clean = value === 0 ? 0 : value;
  return { ok: true, value: clean, text: clinicalNumber(clean) };
}
