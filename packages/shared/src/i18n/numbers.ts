// packages/shared/src/i18n/numbers.ts
//
// One way to print a clinical number, in every language (plan D8): Latin digits, a decimal
// point, no grouping. Nothing here asks the device's formatter. Typed numbers are read by the
// one strict reader, `readTypedNumber` (visits/typedNumber.ts): main's, which the languages
// branch took over in place of its own parser.
//
// No imports and only erasable TypeScript (the review tool loads this file with plain Node).

/** Most digits a number may have: more cannot be held exactly. */
const MAX_DIGITS = 15;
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
