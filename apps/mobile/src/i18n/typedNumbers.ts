// apps/mobile/src/i18n/typedNumbers.ts
//
// Every clinical number a person types on the phone is read here, through the one strict
// parser of the plan (D8, `parseClinicalNumber` in @firstline/shared/i18n). It reads `2,5`,
// `٢٫٥` and `2.5` as 2.5 and refuses what it cannot read for sure (`2,500`, `2.5.1`). A
// refusal is one translated sentence that names the field; the form then saves nothing.
//
// Before this, each form read its own way: `parseFloat`, `Number()` and small regexes that
// turned the first comma into a point. `2,500` was stored as 2.5, and a typing filter that
// dropped a second point turned `2.5.1` into 2.51 (docs/features/languages/seen-phone.md →
// Phase 5).
//
// What the parser lacks for the phone, wrapped here (numbers.ts is not the phone's file):
// - a sentence for each refusal (the parser gives a reason code only);
// - a check of several fields of one entry (feet and inches, a row of the limits table);
// - normalizing text for the shared readers that still read only Latin digits and a point
//   (`padNumber`, `readMeasureEntry`, `readPositive`): they get `parsed.text`, which they read
//   as the same number.
//
// Callers name the field in English (a listed label or a marked text); it is drawn here, so
// no translated text travels between files (the stored-value guard follows it no further).
import {
  clinicalNumber,
  parseClinicalNumber,
  t,
  type MessageDescriptor,
  type ParsedClinicalNumber,
} from '@firstline/shared/i18n';
import { FEET_INCHES, type MeasureEntry } from '@firstline/shared/visits';
import { shown } from './words';

const ARABIC_INDIC_ZERO = 0x0660;
const PERSIAN_ZERO = 0x06f0;

/**
 * The field a number is typed into, in English: a label the phone lists (`shown()`), a marked
 * text (`msg()`), or a row of a table with the field's marked name (the row's name is data).
 */
export type FieldLabel = string | MessageDescriptor | { row: string; index: number; field: MessageDescriptor };

function labelText(label: FieldLabel): string {
  if (typeof label === 'string') return shown(label);
  if ('row' in label) {
    return t('{row}, {field}', {
      row: label.row.trim() || t('Row {number}', { number: label.index + 1 }),
      field: t(label.field),
    });
  }
  return t(label);
}

/**
 * What a number field keeps while the person types: Arabic-Indic and Persian digits are shown
 * as 0-9 at once (D8: Latin digits on screen); every other character stays as typed, so the
 * reader sees the point, comma or Arabic decimal mark the person chose. Nothing is dropped
 * or moved: a second point or a letter is refused when the form is saved, not hidden while
 * typing. `max` cuts very long input.
 */
export function keepTyping(input: string, max = 12): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - ARABIC_INDIC_ZERO))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - PERSIAN_ZERO))
    .slice(0, max);
}

type Refusal = Extract<ParsedClinicalNumber, { ok: false }>;

/** One translated sentence for a refused number, naming the field. */
export function refusalSentence(field: FieldLabel, typed: string, refusal: Refusal): string {
  const label = labelText(field);
  switch (refusal.reason) {
    case 'ambiguous': {
      const [first, second] = refusal.readings ?? [];
      return t('{label}: {typed} could mean {first} or {second}; type the number without a thousands mark.', {
        label,
        typed: typed.trim(),
        first: clinicalNumber(first),
        second: clinicalNumber(second),
      });
    }
    case 'grouping':
      return t('{label}: type the number without a thousands mark.', { label });
    case 'mixed-digits':
      return t('{label}: type the number in one kind of digits.', { label });
    case 'too-long':
      return t('{label}: the number has too many digits.', { label });
    default:
      return t('{label}: enter a number.', { label });
  }
}

export type TypedRead =
  | { ok: true; value: number | null; text: string }
  | { ok: false; error: string; reason: Refusal['reason'] };

/** One typed clinical number, read strictly. Empty is `value: null`. */
export function readTyped(field: FieldLabel, typed: string | null | undefined): TypedRead {
  const parsed = parseClinicalNumber(typed ?? '');
  if (parsed.ok) return parsed;
  return { ok: false, reason: parsed.reason, error: refusalSentence(field, typed ?? '', parsed) };
}

/**
 * The same text in the form the shared readers take (`2,5` → `2.5`, `٢٫٥` → `2.5`), or the
 * refusal. Empty stays empty.
 */
export function strictText(field: FieldLabel, typed: string | null | undefined): { ok: true; text: string } | { ok: false; error: string } {
  const read = readTyped(field, typed);
  if (!read.ok) return { ok: false, error: read.error };
  return { ok: true, text: read.text };
}

/**
 * A height, weight or temperature entry with every typed part read strictly (the number, or
 * feet and inches) and written back as `strictText` gives it, for `readMeasureEntry`.
 */
export function strictMeasureEntry(entry: MeasureEntry, field: FieldLabel): { ok: true; entry: MeasureEntry } | { ok: false; error: string } {
  if (entry.unit === FEET_INCHES) {
    const feet = strictText(field, entry.feet);
    if (!feet.ok) return feet;
    const inches = strictText(field, entry.inches);
    if (!inches.ok) return inches;
    return { ok: true, entry: { ...entry, feet: feet.text, inches: inches.text } };
  }
  const value = strictText(field, entry.value);
  if (!value.ok) return value;
  return { ok: true, entry: { ...entry, value: value.text } };
}
