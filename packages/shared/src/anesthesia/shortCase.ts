// packages/shared/src/anesthesia/shortCase.ts
// The kind of a case (docs/features/anesthesia/round-2/contract.md, "The case: kind"). A case is
// an operation, as every case was before round 2, or a short case: anesthesia work outside an
// operation (a block on the ward, airway help in the emergency room) charted on one screen.
//
// The kind is set when the case is made and never changes. It is stored as text: the lists here
// are what the server checks, so a change to them needs no database change. Pure.
//
// DRAFT, NOT YET CHECKED BY A CLINICIAN: SHORT_CASE_KINDS and their labels.
import { camelKeys, type ValidationResult } from './api';
import { blank, listed, oneOf } from './bodyRead';
import { DRAFT_LABEL } from './catalog';

export const CASE_KINDS = ['operation', 'short'] as const;
export type CaseKind = (typeof CASE_KINDS)[number];

/** What every case made before round 2 is, and what a body without `kind` means. */
export const DEFAULT_CASE_KIND: CaseKind = 'operation';

/** Draft, not yet checked by a clinician. What a short case was for. */
export const SHORT_CASE_KINDS = [
  'airway_help',
  'nerve_block',
  'line',
  'sedation_elsewhere',
  'epidural_or_pain',
  'other',
] as const;
export type ShortCaseKind = (typeof SHORT_CASE_KINDS)[number];

/** Draft, not yet checked by a clinician. */
export const SHORT_CASE_KIND_LABELS: Readonly<Record<ShortCaseKind, string>> = {
  airway_help: 'Airway help',
  nerve_block: 'Nerve block',
  line: 'Line placement',
  sedation_elsewhere: 'Sedation outside the operating room',
  epidural_or_pain: 'Epidural or pain procedure',
  other: 'Other',
};

/** The mark every screen puts beside the list while it is a draft. */
export const SHORT_CASE_KINDS_NOTE = DRAFT_LABEL;

/** Column sizes (`surgical_cases.kind`, `surgical_cases.short_kind`). */
export const CASE_KIND_LIMITS = { kindMax: 16, shortKindMax: 32 } as const;

/**
 * The kind of a stored case. A row from before round 2, a row a phone holds without the column,
 * or a value this build does not know all read as an operation: an older build shows a short
 * case as an ordinary case, never the other way round.
 */
export function caseKindOf(value: unknown): CaseKind {
  return value === 'short' ? 'short' : DEFAULT_CASE_KIND;
}

export function isShortCase(row: { kind?: unknown } | null | undefined): boolean {
  return caseKindOf(row?.kind) === 'short';
}

/** The short kind of a stored case, or null: for an operation, and for a value not on the list. */
export function shortCaseKindOf(row: { kind?: unknown; shortKind?: unknown } | null | undefined): ShortCaseKind | null {
  if (!isShortCase(row)) return null;
  return oneOf(row?.shortKind, SHORT_CASE_KINDS);
}

/** The label of a short case's kind. A value not on the list reads as "Other". */
export function shortCaseKindLabel(value: unknown): string {
  return SHORT_CASE_KIND_LABELS[oneOf(value, SHORT_CASE_KINDS) ?? 'other'];
}

export interface CaseKindFields {
  kind: CaseKind;
  shortKind: ShortCaseKind | null;
}

/**
 * Reads `kind` and `shortKind` of a body that makes a case (camelCase or column names).
 * No `kind`: an operation. A short case needs a short kind from the list; an operation has none.
 */
export function validateCaseKind(body: unknown): ValidationResult<CaseKindFields> {
  const b = camelKeys(body);
  if (!b) return { ok: false, errors: ['Send the fields as a JSON object.'] };
  const errors: string[] = [];
  let kind: CaseKind = DEFAULT_CASE_KIND;
  if (!blank(b, 'kind')) {
    const read = oneOf(b.kind, CASE_KINDS);
    if (read === null) errors.push(`kind must be ${listed(CASE_KINDS)}.`);
    else kind = read;
  }
  let shortKind: ShortCaseKind | null = null;
  if (!blank(b, 'shortKind')) {
    shortKind = oneOf(b.shortKind, SHORT_CASE_KINDS);
    if (shortKind === null) errors.push(`shortKind must be one of: ${SHORT_CASE_KINDS.join(', ')}.`);
    else if (kind !== 'short') errors.push('shortKind is only for a short case.');
  } else if (kind === 'short' && errors.length === 0) {
    errors.push('A short case needs shortKind.');
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: { kind, shortKind } };
}
