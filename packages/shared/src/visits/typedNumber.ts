// packages/shared/src/visits/typedNumber.ts
//
// How a number a person typed is read, for every clinical form (web, phone and server). It
// must never store a different number than the one typed, so it reads strictly:
//
// - a decimal point or a decimal comma: `2.5` and `2,5` are 2.5;
// - Arabic-Indic and Persian digits (`٢٫٥`, `۲٫۵`), one script per number;
// - a leading `+` or `-`, and spaces around the number.
//
// It refuses, as unclear, a number that could be read two ways or is written with more than
// one mark: `2,500` and `2.500` (two and a half, or two thousand five hundred?), grouped
// numbers (`1 000`, `1,234.5`), `2.5.1`, and digits of two scripts. `0,500` is read (0.5): a
// thousands mark never follows a lone zero. Text that is not a number at all (`<0.5`, `tall`)
// is refused as not a number, so callers keep their own sentence for it (labs keep it as text).
//
// Languages branch: this is the one reader of typed numbers (the facade's own reader and the
// phone's were folded into it). `typedNumberHelp` says `plainNumberHelp` in a reader's language.
import { msg, type I18n } from "../i18n";

export type TypedNumberRead =
  | { ok: true; value: number | null }
  | { ok: false; unclear: boolean };

// Direction marks carry no meaning in a number; the isolates are what a right-to-left screen
// wraps a drawn number in, so a number copied from such a screen reads as typed.
const DIRECTION_MARKS = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069\ufeff]/g;
const SCRIPTS = [/[0-9]/, /[\u0660-\u0669]/, /[\u06f0-\u06f9]/];
// A sign, then only digits and the marks people use inside numbers.
const NUMBER_LIKE = /^[+\-\u2212]?[0-9\u0660-\u0669\u06f0-\u06f9.,\u066b\u066c'\u2019 _]+$/;

/** Arabic-Indic and Persian digits written as 0-9. Everything else stays as it is. */
export function latinDigits(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** A typed number: its value (null for an empty field), or why it was refused. */
export function readTypedNumber(text: string | null | undefined): TypedNumberRead {
  const raw = (text ?? "").replace(DIRECTION_MARKS, "").trim();
  if (raw === "") return { ok: true, value: null };
  const scripts = SCRIPTS.filter((re) => re.test(raw)).length;
  if (scripts === 0 || !NUMBER_LIKE.test(raw)) return { ok: false, unclear: false };
  if (scripts > 1) return { ok: false, unclear: true };
  const m = /^([+\-\u2212]?)(\d*)(?:([.,\u066b])(\d*))?$/.exec(latinDigits(raw));
  if (!m) return { ok: false, unclear: true };
  const [, sign, whole, mark, fraction = ""] = m;
  if (whole === "" && fraction === "") return { ok: false, unclear: true };
  // More digits than a number holds exactly would be stored as another number.
  if (whole.replace(/^0+/, "").length + fraction.length > 15) return { ok: false, unclear: true };
  // One point or comma, then exactly three digits, after one to three digits: 2.5 or 2500?
  if ((mark === "." || mark === ",") && fraction.length === 3 && /^\d{1,3}$/.test(whole) && whole !== "0") {
    return { ok: false, unclear: true };
  }
  const negative = sign === "-" || sign === "\u2212";
  const value = Number(`${negative ? "-" : ""}${whole || "0"}.${fraction || "0"}`);
  if (!Number.isFinite(value)) return { ok: false, unclear: true };
  return { ok: true, value: value === 0 ? 0 : value };
}

/** True when the text looks like a number but can't be read for sure. */
export function isUnclearNumber(read: TypedNumberRead): boolean {
  return !read.ok && read.unclear;
}

/** Said when a typed number is refused as unclear. */
export const PLAIN_NUMBER_HELP = "type a plain number, such as 2.5 or 2500, without thousands separators.";

/** The sentence for one field: "Weight: type a plain number, such as 2.5 or 2500, ...". */
export function plainNumberHelp(label: string): string {
  const name = label.trim();
  return name ? `${name}: ${PLAIN_NUMBER_HELP}` : `T${PLAIN_NUMBER_HELP.slice(1)}`;
}

const HELP_WITH_LABEL = msg("{label}: type a plain number, such as 2.5 or 2500, without thousands separators.");
const HELP_WITHOUT_LABEL = msg("Type a plain number, such as 2.5 or 2500, without thousands separators.");

/** `plainNumberHelp` in the reader's language; without a translator, exactly `plainNumberHelp`. */
export function typedNumberHelp(label: string, i18n?: I18n): string {
  if (!i18n) return plainNumberHelp(label);
  const name = label.trim();
  return name ? i18n.t(HELP_WITH_LABEL, { label: name }) : i18n.t(HELP_WITHOUT_LABEL);
}
