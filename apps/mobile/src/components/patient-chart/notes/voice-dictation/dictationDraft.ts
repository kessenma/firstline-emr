// What a dictation keeps in its draft note while it runs (crash safety), as pure helpers.
// The hook that writes it is useDictationDraftAutosave.ts; tests in __tests__/dictationDraft.test.ts.
//
// Rule: the dictation views hold the WHOLE note text (a draft's own text plus what was dictated
// into it), so a write puts the view's four fields into the note as they are. Only Smart, which
// returns just the new text, appends to the draft first (appendDictatedText).

import type { DictationResult } from './useVoiceDictation';

export const DICTATED_FIELDS = ['procedureName', 'diagnosis', 'notes', 'plan'] as const;
export type DictatedField = (typeof DICTATED_FIELDS)[number];

/** True when any of the four fields has text. */
export function hasDictatedText(fields: DictationResult | null | undefined): boolean {
  if (!fields) return false;
  return DICTATED_FIELDS.some(key => (fields[key] ?? '').trim().length > 0);
}

/** The four fields, trimmed, empty ones left out (the shape the views' getResult returns). */
export function cleanDictation(fields: Partial<Record<DictatedField, string>>): DictationResult {
  const out: DictationResult = {};
  for (const key of DICTATED_FIELDS) {
    const value = (fields[key] ?? '').trim();
    if (value) out[key] = value;
  }
  return out;
}

/**
 * The fields with the sentence being spoken added to the current field, so a crash keeps it.
 * `live` is the recognizer's partial text for `current`; 'prepend' puts it in front (Guided's
 * Insert mode), otherwise it goes after the field's text.
 */
export function withLiveText(
  values: Record<DictatedField, string>,
  current: DictatedField,
  live: string,
  placement: 'append' | 'prepend' = 'append',
): DictationResult {
  const spoken = live.trim();
  if (!spoken) return cleanDictation(values);
  const existing = (values[current] ?? '').trim();
  const joined = !existing
    ? spoken
    : placement === 'prepend'
      ? `${spoken} ${existing}`
      : `${existing} ${spoken}`;
  return cleanDictation({ ...values, [current]: joined });
}

/** The procedure note content of a NEW dictated note (same shape the note form writes). */
export function newDictatedContent(
  attendingPhysician: string,
  fields: DictationResult,
): Record<string, unknown> {
  return {
    attendingPhysician,
    procedureName: fields.procedureName || '',
    diagnosis: fields.diagnosis || '',
    cptCodes: [],
    icd10Codes: [],
    notes: fields.notes || '',
    plan: fields.plan || '',
  };
}

/** A draft's content with the dictated fields put in; everything else in it is kept. */
export function draftContentWith(
  existing: Record<string, unknown> | null | undefined,
  fields: DictationResult,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...(existing ?? {}) };
  for (const key of DICTATED_FIELDS) next[key] = fields[key] || '';
  return next;
}

/**
 * New text appended to a draft's own text, field by field ("old new"). For Smart, whose result
 * holds only what was just dictated.
 */
export function appendDictatedText(
  existing: DictationResult | null | undefined,
  added: DictationResult,
): DictationResult {
  const out: Partial<Record<DictatedField, string>> = {};
  for (const key of DICTATED_FIELDS) {
    const prev = (existing?.[key] ?? '').trim();
    const next = (added[key] ?? '').trim();
    out[key] = prev && next ? `${prev} ${next}` : next || prev;
  }
  return cleanDictation(out);
}

/** The four fields of a note's content, for the dictation views' initial text. */
export function dictationFromContent(content: unknown): DictationResult {
  if (!content || typeof content !== 'object') return {};
  const c = content as Record<string, unknown>;
  const pick = (key: DictatedField) => (typeof c[key] === 'string' ? (c[key] as string) : '');
  return cleanDictation({
    procedureName: pick('procedureName'),
    diagnosis: pick('diagnosis'),
    notes: pick('notes'),
    plan: pick('plan'),
  });
}

/** A stable key for "is this the text we already wrote". */
export function dictationKey(fields: DictationResult): string {
  return JSON.stringify(DICTATED_FIELDS.map(key => (fields[key] ?? '').trim()));
}

export type AutosaveStep = 'none' | 'create' | 'update';

/**
 * What an autosave should do now: create the ONE draft once there is text and none exists,
 * update it when the text differs from what was last written, else nothing. A session that
 * starts from an existing draft has that draft's id from the start and never creates.
 */
export function nextAutosaveStep(args: {
  draftId: string | null;
  fields: DictationResult;
  lastWrittenKey: string | null;
}): AutosaveStep {
  const key = dictationKey(args.fields);
  if (!args.draftId) return hasDictatedText(args.fields) ? 'create' : 'none';
  return key === args.lastWrittenKey ? 'none' : 'update';
}

/** The first field with no text (where Hands-Free starts on a draft), or null when all have. */
export function firstEmptyField(fields: DictationResult | null | undefined): DictatedField | null {
  for (const key of DICTATED_FIELDS) {
    if (!(fields?.[key] ?? '').trim()) return key;
  }
  return null;
}

/**
 * Where Hands-Free starts on a draft, and which fields it passes over: the first empty field,
 * skipping fields that already have text. When every field has text it walks all four again
 * (new speech is appended), so Dictate on a full draft still does something.
 */
export function handsFreePlan(initial: DictationResult | null | undefined): {
  startIndex: number;
  skip: ReadonlySet<DictatedField>;
} {
  const filled = DICTATED_FIELDS.filter(key => (initial?.[key] ?? '').trim());
  if (filled.length === DICTATED_FIELDS.length) return { startIndex: 0, skip: new Set() };
  const first = firstEmptyField(initial);
  return { startIndex: first ? DICTATED_FIELDS.indexOf(first) : 0, skip: new Set(filled) };
}

/** The field after `index` that Hands-Free should ask for, or -1 when it is done. */
export function nextHandsFreeIndex(index: number, skip: ReadonlySet<DictatedField>): number {
  for (let i = index + 1; i < DICTATED_FIELDS.length; i++) {
    if (!skip.has(DICTATED_FIELDS[i])) return i;
  }
  return -1;
}
