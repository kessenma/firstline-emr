// Docs: https://docs.firstline.care/clinicians/anesthesia/short-cases/
// apps/mobile/src/utils/anesthesia/shortCase.ts
// The short case on the phone (round 2, plan D9): anesthesia work outside an operation (a
// sedation, a block, local only) charted on one screen. This file is that screen's view model:
// what starting one writes, and what the open case reads. Pure: no React, no database.
//
// The kinds, their labels and the short Missing list are the shared draft
// (@firstline/shared/anesthesia shortCase.ts, missing.ts): nothing of them is decided here.
//
// What a short case never does:
// - It charts nothing by itself. Starting one writes the case and the one start time the person
//   confirmed; every other entry is a tap of that person.
// - Its kind is set when it is made and never changes. No statement here changes it.
// - It picks no mission by itself: its mission is the one the start form settled on, by the rule
//   every case started from a chart follows (@firstline/shared/anesthesia caseMission.ts). With
//   none, the row names none and the server decides.
// - It proposes no dose, no rate and no total, and it touches nothing of the patient's chart.
import { msg, type MessageDescriptor } from '@firstline/shared/i18n';
import {
  ANESTHESIA_LIMITS,
  DRAFT_LABEL,
  MONITOR_KEYS,
  SHORT_CASE_KINDS,
  SHORT_CASE_KIND_LABELS,
  SHORT_CASE_MISSING_NOTE,
  active,
  roundFields,
  shortCaseKindLabel,
  shortCaseLines,
  shortMissingList,
  type Author,
  type CaseInfusionStep,
  type CaseRecord,
  type MissingItem,
  type RoundField,
  type ShortCaseKind,
  type ShortCaseLines,
} from '@firstline/shared/anesthesia';
import { recordWord, said } from './reader';
import { ANES_TABLES, eventStatement, insert, type PhoneCase, type Statement } from './rows';

/** The button beside "Start a case", the screen's title and the word before a kind on a list. */
export const SHORT_CASE_TITLE = 'Short case';
export const SHORT_CASE_ABOUT = 'Anesthesia work outside an operation: a sedation, a block, local only. One screen, no template and no checklist.';
export const SHORT_KIND_QUESTION = 'What is it for?';
export const SHORT_WHERE_LABEL = 'Where';
export const SHORT_WHERE_HINT = 'As you would say it: the ward, the emergency room. It can be left empty.';
export const SHORT_START_LABEL = 'Started';
export const SHORT_START_HINT = 'The one entry made for you: the start time you confirm here. Nothing else is charted by itself.';
export const SHORT_START_BUTTON = 'Start the short case';
export const SHORT_KIND_NEEDED = 'Choose what the short case is for.';
export const SHORT_KIND_FIXED = "A case's kind cannot be changed later.";
/** One sentence wherever the limit check shows on a short case (plan, phase 10). */
export const SHORT_LIMIT_NOTE = 'The limit check counts the doses of this short case only.';
export const SHORT_FINISH_BUTTON = 'Finish';
export const SHORT_FINISH_HINT = 'Finish charts the end time. The record can still be added to until it is signed.';
export const SHORT_NOT_RECORDED = 'not recorded';
export const SHORT_NOT_CHARTED = 'not charted';

/** The longest place the server keeps (`surgical_cases.hospital`). */
export const SHORT_WHERE_MAX = ANESTHESIA_LIMITS.shortMax;

/**
 * The phone's own sentences of the short case, and the shared draft's words it draws (the kinds
 * and the short Missing list), marked for the list of texts. The constants stay English: a
 * kind's label is also what is stored as the case's line.
 */
export const SHORT_CASE_SENTENCES: readonly MessageDescriptor[] = [
  msg('Short case'),
  msg('Anesthesia work outside an operation: a sedation, a block, local only. One screen, no template and no checklist.'),
  msg('What is it for?'),
  msg('Where'),
  msg('As you would say it: the ward, the emergency room. It can be left empty.'),
  msg('Started'),
  msg('The one entry made for you: the start time you confirm here. Nothing else is charted by itself.'),
  msg('Start the short case'),
  msg('Choose what the short case is for.'),
  msg("A case's kind cannot be changed later."),
  msg('The limit check counts the doses of this short case only.'),
  msg('Finish'),
  msg('Finish charts the end time. The record can still be added to until it is signed.'),
  msg('not recorded'),
  msg('not charted'),
  // The short Missing list (SHORT_CASE_MISSING).
  msg('No start time'),
  msg('No end time'),
  msg('No dose charted'),
  msg('No note'),
];

/** The kinds' labels (SHORT_CASE_KIND_LABELS), marked as words of the record. */
export const SHORT_CASE_KIND_WORDS: readonly MessageDescriptor[] = [
  msg('Airway help', { context: 'anesthesia' }),
  msg('Nerve block', { context: 'anesthesia' }),
  msg('Line placement', { context: 'anesthesia' }),
  msg('Sedation outside the operating room', { context: 'anesthesia' }),
  msg('Epidural or pain procedure', { context: 'anesthesia' }),
  msg('Other', { context: 'anesthesia' }),
];

// --- Starting one ---

export interface ShortStartDraft {
  /** Nothing is chosen for the person. */
  shortKind: ShortCaseKind | null;
  where: string;
}

export function emptyShortStart(): ShortStartDraft {
  return { shortKind: null, where: '' };
}

export interface ShortStartValue {
  shortKind: ShortCaseKind;
  /** Where it is done, as typed; null when nothing was typed. */
  where: string | null;
}

/** The kinds as the start form offers them: the shared list, in its order. */
export function shortKindChoices(): { value: ShortCaseKind; label: string }[] {
  return SHORT_CASE_KINDS.map((k) => ({ value: k, label: recordWord(SHORT_CASE_KIND_LABELS[k]) }));
}

/** The mark beside the kinds while the list is a draft: "Draft, not yet checked by a clinician." */
export function shortKindsDraftLine(): string {
  return `${recordWord(DRAFT_LABEL)}.`;
}

/** Reads the start form. A kind is needed; the place may be empty. The error is English (draw it with `said`). */
export function readShortStart(draft: ShortStartDraft): { ok: true; value: ShortStartValue } | { ok: false; error: string } {
  if (draft.shortKind === null || !SHORT_CASE_KINDS.includes(draft.shortKind)) return { ok: false, error: SHORT_KIND_NEEDED };
  return { ok: true, value: { shortKind: draft.shortKind, where: draft.where.trim() || null } };
}

/**
 * A new short case and its start time: two rows, nothing else. The case is made running and
 * the person who starts it charts it on this device, as for any case started on a phone. Its
 * line is the kind's label, as the server writes it when none is sent. No template, no way of
 * staffing and no answer about equipment is written: a short case has none. Its mission is
 * written once, here, and never changed.
 */
export function shortCaseStatements(input: {
  caseId: string;
  patientId: string;
  value: ShortStartValue;
  /** The start time the person confirmed (ISO). */
  startAtIso: string;
  /**
   * The mission the case goes on, as the start form settled it (caseMission.ts): the one the
   * patient is planned on, or the person's pick. Null or left out: the row names no mission.
   */
  missionId?: string | null;
  author: Author;
  nowIso: string;
  newId: () => string;
}): Statement[] {
  const { caseId, patientId, value, startAtIso, author, nowIso, newId } = input;
  return [
    insert(ANES_TABLES.CASES, caseId, {
      patient_id: patientId,
      ...(input.missionId ? { mission_id: input.missionId } : {}),
      kind: 'short',
      short_kind: value.shortKind,
      operation: shortCaseKindLabel(value.shortKind),
      hospital: value.where,
      technique: '',
      template_key: '',
      skipped_steps: '[]',
      no_separate_watcher: 0,
      status: 'running',
      charting_user_id: author.id,
      charting_user_name: author.name,
      charting_device_id: author.deviceId,
      charting_since: nowIso,
      created_at: nowIso,
      created_by_id: author.id,
      created_by_name: author.name,
      device_id: author.deviceId,
    }),
    eventStatement({ id: newId(), caseId, patientId, happenedAt: startAtIso, author, nowIso }, { kind: 'anesthesia_start' }),
  ];
}

// --- The open case ---

type ShortCaseSource = Pick<PhoneCase, 'kind' | 'shortKind' | 'hospital'>;

export interface ShortCaseModel {
  /** What it was for, where, and the charted start and end (the web's short layout). */
  facts: ShortCaseLines;
  /** The short Missing list, in the shared draft's English. */
  missing: MissingItem[];
  /** True once the end time is charted: Finish is offered until then. */
  finished: boolean;
}

/** What the short case's screen reads, from the case and what is charted on it. */
export function shortCaseModel(c: ShortCaseSource, record: CaseRecord, infusionSteps: readonly CaseInfusionStep[]): ShortCaseModel {
  const shortKind = c.kind === 'short' ? (c.shortKind ?? null) : null;
  const facts = shortCaseLines({ shortKind, hospital: c.hospital }, record);
  return {
    facts,
    // A drip entry that counts: a block or a sedation given as a drip is not listed as no dose.
    missing: shortMissingList({ shortKind, record, hasDrip: active(infusionSteps).length > 0 }),
    finished: facts.ended !== null,
  };
}

/** The short Missing list's draft mark, as the web words it under its list. */
export function shortMissingNoteValue(): string {
  return recordWord(SHORT_CASE_MISSING_NOTE).toLowerCase();
}

/** "Short case · Nerve block" for a list of cases; null for an operation. */
export function shortCaseListLine(c: Pick<PhoneCase, 'kind' | 'shortKind'>): string | null {
  if (c.kind !== 'short') return null;
  return `${said(SHORT_CASE_TITLE)} · ${recordWord(shortCaseKindLabel(c.shortKind))}`;
}

/**
 * The fields a short case's round offers: every one. A short case is not asked which equipment
 * is in use, so its form cannot leave a field out; whatever is left empty is simply not charted.
 */
export function shortRoundFields(): RoundField[] {
  const everything = Object.fromEntries(MONITOR_KEYS.map((key) => [key, { inUse: true, reason: '' }]));
  return roundFields(everything as Parameters<typeof roundFields>[0]);
}
