// packages/shared/src/visits/typedNumber.ts
//
// How a clinical number a person typed is read, and what they are told when it cannot be.
// One strict reader for every form (plan D8): `parseClinicalNumber` of the i18n facade. It
// reads a decimal comma (`2,5`) and Arabic digits (`٢٫٥`) and refuses what could be read two
// ways (`2,500`, `2.500`: two and a half, or two thousand five hundred) instead of guessing.
//
// The help sentence is English unless the caller passes a reader's translator, so the phone,
// the server's answers and the tests keep English.
import {
  clinicalNumber,
  createI18n,
  msg,
  parseClinicalNumber,
  type ClinicalNumberRefusal,
  type I18n,
} from "../i18n";

const ENGLISH: I18n = createI18n("en");

export type TypedNumberRead =
  | { ok: true; value: number | null }
  | { ok: false; reason: ClinicalNumberRefusal };

/** A typed number: its value (null for an empty field), or why it was refused. */
export function readTypedNumber(text: string | null | undefined): TypedNumberRead {
  const read = parseClinicalNumber(text ?? "");
  return read.ok ? { ok: true, value: read.value } : { ok: false, reason: read.reason };
}

/** True for a refusal of something that looks like a number but can't be read safely. */
export function isUnclearNumber(read: TypedNumberRead): boolean {
  return !read.ok && read.reason !== "not-a-number";
}

/** Said when a typed number could be read two ways, is grouped, or mixes digit scripts. */
export const TYPED_NUMBER_HELP = msg(
  "{label}: type a plain number, such as {decimal} or {whole}, without units or thousands separators.",
);

/** The help sentence for one field, in the reader's language (English by default). */
export function typedNumberHelp(label: string, i18n: I18n = ENGLISH): string {
  return i18n.t(TYPED_NUMBER_HELP, { label, decimal: clinicalNumber(2.5), whole: clinicalNumber(2500) });
}
