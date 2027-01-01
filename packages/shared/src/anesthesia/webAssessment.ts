// packages/shared/src/anesthesia/webAssessment.ts
// The assessment before (plan, Screens → Before) as a form: its lists, the draft a screen
// edits, what is sent to POST /api/anesthesia/assessments, and how a stored assessment reads.
// Pure: no React, no database.
//
// DRAFT, NOT YET CHECKED BY A CLINICIAN. Every label here is our own short wording, written to
// be read by a practitioner before release. None of it is copied from a society's published
// list (plan F19): the class numbers are the familiar ones, the words beside them are ours.
//
// It records what a person picked or typed. It scores nothing and judges nothing: a fasting
// time is shown as a time and a length, never as "long enough".
import { RECORD_ENGLISH, i18nFor } from './reader';
import { clinicalDate, type I18n } from '../i18n';
import { DRAFT_LABEL, TECHNIQUES } from './catalog';
import { formatClock, formatDay, formatMinutes, toMs } from './clock';
import { active, byHappened } from './entries';
import type { AnesthesiaAssessmentRow } from './api';

// --- Lists ---

export const ASA_NUMERALS: readonly string[] = ['I', 'II', 'III', 'IV', 'V', 'VI'];

/** Our own short labels for the six classes. Draft wording for a practitioner to correct. */
export const ASA_CLASS_OPTIONS: readonly { value: number; numeral: string; label: string }[] = [
  { value: 1, numeral: 'I', label: 'Healthy' },
  { value: 2, numeral: 'II', label: 'Mild illness, daily life not limited' },
  { value: 3, numeral: 'III', label: 'Serious illness that limits daily life' },
  { value: 4, numeral: 'IV', label: 'Illness that is a danger to life now' },
  { value: 5, numeral: 'V', label: 'Unlikely to live without this operation' },
  { value: 6, numeral: 'VI', label: 'Organ donor after brain death' },
];

export const ASA_EMERGENCY_LABEL = 'Emergency (E)';

export interface AssessmentChoice {
  value: string;
  label: string;
}

/** What is seen with the mouth open and the tongue out. Draft wording. */
export const MALLAMPATI_OPTIONS: readonly AssessmentChoice[] = [
  { value: '1', label: 'I: whole uvula and the arches seen' },
  { value: '2', label: 'II: uvula partly seen' },
  { value: '3', label: 'III: only the base of the uvula seen' },
  { value: '4', label: 'IV: only the hard palate seen' },
];

export const NORMAL_LIMITED_OPTIONS: readonly AssessmentChoice[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'limited', label: 'Limited' },
];

export const TEETH_OPTIONS: readonly AssessmentChoice[] = [
  { value: 'nothing', label: 'Nothing to note' },
  { value: 'loose', label: 'Loose teeth' },
  { value: 'dentures', label: 'Dentures or a bridge' },
  { value: 'missing', label: 'Teeth missing' },
];

export const YES_NO_OPTIONS: readonly AssessmentChoice[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

/**
 * The key of the one airway item that is a person's own verdict: "Airway expected to be
 * difficult". It is the only source of an airway mark anywhere in the app. Nothing works it out
 * from the other findings, and an assessment that has no answer for it says nothing about it
 * (it does not say "no").
 */
export const AIRWAY_EXPECTED_DIFFICULT_KEY = 'expected_difficult';

/** The airway findings the form asks for, each stored under its key in `airway`. */
export const AIRWAY_ITEMS: readonly { key: string; label: string; options: readonly AssessmentChoice[] }[] = [
  { key: 'mallampati', label: 'Mallampati class', options: MALLAMPATI_OPTIONS },
  { key: 'mouth_opening', label: 'Mouth opening', options: NORMAL_LIMITED_OPTIONS },
  { key: 'neck_movement', label: 'Neck movement', options: NORMAL_LIMITED_OPTIONS },
  { key: 'teeth', label: 'Teeth', options: TEETH_OPTIONS },
  { key: AIRWAY_EXPECTED_DIFFICULT_KEY, label: 'Airway expected to be difficult', options: YES_NO_OPTIONS },
];

/**
 * The tick as it was given: 'yes', 'no', or null when the assessment has no answer for it (every
 * assessment made before the question existed).
 */
export function expectedDifficultAirway(row: Pick<AnesthesiaAssessmentRow, 'airway'>): PlusMinus | null {
  const v = row.airway?.[AIRWAY_EXPECTED_DIFFICULT_KEY];
  return v === 'yes' || v === 'no' ? v : null;
}

/** Free text beside the airway findings and beside the history, stored under this key. */
export const ASSESSMENT_NOTE_KEY = 'note';

/** History as plus/minus items: each is answered yes, no, or left unanswered. Draft list. */
export const HISTORY_ITEMS: readonly { key: string; label: string }[] = [
  { key: 'heart', label: 'Heart disease' },
  { key: 'blood_pressure', label: 'High blood pressure' },
  { key: 'lungs', label: 'Asthma or lung disease' },
  { key: 'diabetes', label: 'Diabetes' },
  { key: 'kidney', label: 'Kidney disease' },
  { key: 'liver', label: 'Liver disease' },
  { key: 'bleeding', label: 'Bleeding problem or blood thinner' },
  { key: 'reflux', label: 'Reflux' },
  { key: 'sleep_apnea', label: 'Stops breathing in sleep' },
  { key: 'smoker', label: 'Smokes' },
  { key: 'pregnant', label: 'Pregnant or could be' },
  { key: 'own_problem', label: 'Problem with an earlier anesthetic' },
  { key: 'family_problem', label: 'Family member with an anesthetic problem' },
];

export type PlusMinus = 'yes' | 'no';

export const READY_LABEL = 'Ready';
export const NOT_READY_LABEL = 'Not ready';

// --- The draft a form edits ---

export interface AssessmentDraft {
  asaClass: number | null;
  asaEmergency: boolean;
  /** Airway item key → the option's value. Unanswered items are absent. */
  airway: Record<string, string>;
  airwayNote: string;
  /** A date-and-time field's value on this device's clock ("2026-12-19T22:00"), or ''. */
  lastSolidsAt: string;
  lastClearFluidsAt: string;
  history: Record<string, PlusMinus>;
  historyNote: string;
  /** One of TECHNIQUES, or ''. */
  technique: string;
  planNote: string;
  consentNoted: boolean;
  ready: boolean;
  note: string;
}

export function emptyAssessmentDraft(): AssessmentDraft {
  return {
    asaClass: null,
    asaEmergency: false,
    airway: {},
    airwayNote: '',
    lastSolidsAt: '',
    lastClearFluidsAt: '',
    history: {},
    historyNote: '',
    technique: '',
    planNote: '',
    consentNoted: false,
    ready: false,
    note: '',
  };
}

const two = (n: number) => String(n).padStart(2, '0');

/** An ISO time as a date-and-time field's value on this device's clock. '' when unreadable. */
export function isoToLocalInput(iso: string | null | undefined): string {
  const ms = toMs(iso);
  if (ms === null) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** A date-and-time field's value as an ISO time, or null when empty or unreadable. */
export function localInputToIso(value: string): string | null {
  const t = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(t)) return null;
  const ms = new Date(t).getTime();
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

const PLAN_SEPARATOR = ': ';

/** The stored plan text: the technique, then anything typed beside it. */
export function planText(technique: string, planNote: string): string | null {
  const t = technique.trim();
  const n = planNote.trim();
  if (t && n) return `${t}${PLAN_SEPARATOR}${n}`;
  return t || n || null;
}

/** The stored plan text back as the form's two fields. */
export function planParts(plan: string | null | undefined): { technique: string; planNote: string } {
  const text = (plan ?? '').trim();
  for (const technique of TECHNIQUES) {
    if (text === technique) return { technique, planNote: '' };
    if (text.startsWith(`${technique}${PLAN_SEPARATOR}`)) {
      return { technique, planNote: text.slice(technique.length + PLAN_SEPARATOR.length).trim() };
    }
  }
  return { technique: '', planNote: text };
}

/** An answer as text. A phone may keep a class as a number (2), a form as text ("2"). */
const asText = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

/** A stored assessment as a draft, to start a correction from what was written. */
export function assessmentDraftFrom(
  row: Pick<
    AnesthesiaAssessmentRow,
    'asaClass' | 'asaEmergency' | 'airway' | 'lastSolidsAt' | 'lastClearFluidsAt' | 'history' | 'plan' | 'consentNoted' | 'ready' | 'note'
  >,
): AssessmentDraft {
  const airway: Record<string, string> = {};
  for (const item of AIRWAY_ITEMS) {
    const v = asText(row.airway?.[item.key]);
    if (item.options.some((o) => o.value === v)) airway[item.key] = v;
  }
  const history: Record<string, PlusMinus> = {};
  for (const item of HISTORY_ITEMS) {
    const v = row.history?.[item.key];
    if (v === 'yes' || v === 'no') history[item.key] = v;
  }
  return {
    asaClass: row.asaClass,
    asaEmergency: row.asaEmergency,
    airway,
    airwayNote: asText(row.airway?.[ASSESSMENT_NOTE_KEY]),
    lastSolidsAt: isoToLocalInput(row.lastSolidsAt),
    lastClearFluidsAt: isoToLocalInput(row.lastClearFluidsAt),
    history,
    historyNote: asText(row.history?.[ASSESSMENT_NOTE_KEY]),
    ...planParts(row.plan),
    consentNoted: row.consentNoted,
    ready: row.ready,
    note: row.note ?? '',
  };
}

/** A plus/minus answer for one history item; picking the same answer again clears it. */
export function withHistoryAnswer(
  history: Readonly<Record<string, PlusMinus>>,
  key: string,
  answer: PlusMinus,
): Record<string, PlusMinus> {
  const next = { ...history };
  if (next[key] === answer) delete next[key];
  else next[key] = answer;
  return next;
}

/** What POST /api/anesthesia/assessments takes from a web form (the server fills the author). */
export interface AssessmentFormBody {
  id: string;
  patientId: string;
  caseId: string | null;
  happenedAt: string;
  enteredAt: string;
  deviceId: string;
  replaces: string | null;
  asaClass: number | null;
  asaEmergency: boolean;
  airway: Record<string, string>;
  lastSolidsAt: string | null;
  lastClearFluidsAt: string | null;
  history: Record<string, string>;
  plan: string | null;
  consentNoted: boolean;
  ready: boolean;
  note: string | null;
}

/** The device name a web form writes on what it saves. */
export const WEB_DEVICE_ID = 'web';

export const LAST_SOLIDS_LABEL = 'Last solid food';
export const LAST_CLEAR_FLUIDS_LABEL = 'Last clear fluid';

export const ASSESSMENT_EMPTY_ERROR = 'Nothing is filled in yet.';
export const ASSESSMENT_READY_NEEDS = 'Pick the ASA class and the plan before marking the patient Ready.';

/**
 * Reads the form. An assessment may be saved half done (not ready). Marking it Ready needs the
 * class and the plan; a fasting time can't be later than now.
 */
export function readAssessmentDraft(
  draft: AssessmentDraft,
  context: { id: string; patientId: string; caseId?: string | null; replaces?: string | null; nowMs: number },
): { ok: true; value: AssessmentFormBody } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const nowIso = new Date(context.nowMs).toISOString();

  const fasting = (typed: string, what: string): string | null => {
    if (typed.trim() === '') return null;
    const iso = localInputToIso(typed);
    if (iso === null) {
      errors.push(`${what}: give a date and a time.`);
      return null;
    }
    if ((toMs(iso) ?? 0) > context.nowMs) {
      errors.push(`${what}: the time can't be later than now.`);
      return null;
    }
    return iso;
  };
  const lastSolidsAt = fasting(draft.lastSolidsAt, LAST_SOLIDS_LABEL);
  const lastClearFluidsAt = fasting(draft.lastClearFluidsAt, LAST_CLEAR_FLUIDS_LABEL);

  if (draft.asaClass !== null && !ASA_CLASS_OPTIONS.some((o) => o.value === draft.asaClass)) {
    errors.push('The ASA class must be I to VI.');
  }

  const airway: Record<string, string> = {};
  for (const item of AIRWAY_ITEMS) {
    const v = draft.airway[item.key];
    if (v && item.options.some((o) => o.value === v)) airway[item.key] = v;
  }
  if (draft.airwayNote.trim()) airway[ASSESSMENT_NOTE_KEY] = draft.airwayNote.trim();

  const history: Record<string, string> = {};
  for (const item of HISTORY_ITEMS) {
    const v = draft.history[item.key];
    if (v === 'yes' || v === 'no') history[item.key] = v;
  }
  if (draft.historyNote.trim()) history[ASSESSMENT_NOTE_KEY] = draft.historyNote.trim();

  const plan = planText(draft.technique, draft.planNote);
  const note = draft.note.trim() || null;

  const anything =
    draft.asaClass !== null ||
    draft.asaEmergency ||
    Object.keys(airway).length > 0 ||
    lastSolidsAt !== null ||
    lastClearFluidsAt !== null ||
    Object.keys(history).length > 0 ||
    plan !== null ||
    draft.consentNoted ||
    draft.ready ||
    note !== null;
  if (!anything && errors.length === 0) errors.push(ASSESSMENT_EMPTY_ERROR);
  if (draft.ready && (draft.asaClass === null || draft.technique.trim() === '')) errors.push(ASSESSMENT_READY_NEEDS);

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      id: context.id,
      patientId: context.patientId,
      caseId: context.caseId ?? null,
      happenedAt: nowIso,
      enteredAt: nowIso,
      deviceId: WEB_DEVICE_ID,
      replaces: context.replaces ?? null,
      asaClass: draft.asaClass,
      asaEmergency: draft.asaEmergency,
      airway,
      lastSolidsAt,
      lastClearFluidsAt,
      history,
      plan,
      consentNoted: draft.consentNoted,
      ready: draft.ready,
      note,
    },
  };
}

// --- Reading stored assessments ---

type Ordered = Pick<AnesthesiaAssessmentRow, 'happenedAt' | 'enteredAt' | 'status'>;

/** The newest assessment that is not struck, or null. A correction replaces the one before it. */
export function newestAssessment<T extends Ordered>(rows: readonly T[]): T | null {
  const sorted = byHappened(active(rows));
  return sorted.length > 0 ? sorted[sorted.length - 1] : null;
}

/** "Anesthesia: ready": the newest assessment that is not struck says Ready. */
export function isAnesthesiaReady(rows: readonly (Ordered & Pick<AnesthesiaAssessmentRow, 'ready'>)[]): boolean {
  return newestAssessment(rows)?.ready === true;
}

/** "II" or "II E"; '' when no class was given. */
export function asaClassText(row: Pick<AnesthesiaAssessmentRow, 'asaClass' | 'asaEmergency'>): string {
  const numeral = row.asaClass !== null ? (ASA_NUMERALS[row.asaClass - 1] ?? '') : '';
  if (!numeral) return row.asaEmergency ? 'E' : '';
  return row.asaEmergency ? `${numeral} E` : numeral;
}

/** "19 Dec 2026 22:00" on this device's clock. */
export function dayAndClock(iso: string | null | undefined, i18n: I18n = RECORD_ENGLISH): string {
  const ms = toMs(iso);
  if (ms === null) return '';
  // Another language: the facade's date and time, one value with one direction.
  if (i18nFor(i18n).translated) return clinicalDate(new Date(ms), 'dateTime', i18n);
  return `${formatDay(iso, i18n)} ${formatClock(iso)}`;
}

/** "19 Dec 2026 22:00 (10 h 05 min before the assessment)". A time and a length, nothing more. */
export function fastingText(at: string | null, assessedAt: string, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  const ms = toMs(at);
  const then = toMs(assessedAt);
  if (ms === null) return t('not recorded');
  if (then === null || then < ms) return dayAndClock(at, i18n);
  return t('{when} ({length} before the assessment)', { when: dayAndClock(at, i18n), length: formatMinutes(then - ms, i18n) });
}

/**
 * The stored plan as it is drawn. English: the stored text. Another language: the technique's
 * word in that language, then what was typed, held as typed. Nothing is stored from this.
 */
export function planShown(plan: string | null | undefined, i18n: I18n = RECORD_ENGLISH): string {
  const { word, value, translated } = i18nFor(i18n);
  const text = (plan ?? '').trim();
  if (!text || !translated) return text;
  const { technique, planNote } = planParts(text);
  if (!technique) return value(text);
  return planNote ? `${word(technique)}${PLAN_SEPARATOR}${value(planNote)}` : word(technique);
}

export interface AssessmentLine {
  label: string;
  value: string;
}

const choiceLabel = (options: readonly AssessmentChoice[], value: unknown): string | null =>
  options.find((o) => o.value === asText(value))?.label ?? null;

/** A stored assessment as labelled lines, for the chart and the printed page. */
export function assessmentLines(row: AnesthesiaAssessmentRow, i18n: I18n = RECORD_ENGLISH): AssessmentLine[] {
  const { t, word, value, translated } = i18nFor(i18n);
  const lines: AssessmentLine[] = [];

  const asa = asaClassText(row);
  const asaLabel = ASA_CLASS_OPTIONS.find((o) => o.value === row.asaClass)?.label;
  const asaMeaning = asaLabel ? (row.asaEmergency ? t('{meaning}, emergency', { meaning: word(asaLabel) }) : word(asaLabel)) : '';
  lines.push({
    label: t('ASA class'),
    value: asa ? `${value(asa)}${asaMeaning ? ` (${asaMeaning})` : ''}` : t('not recorded'),
  });

  const airway: string[] = [];
  for (const item of AIRWAY_ITEMS) {
    const label = choiceLabel(item.options, row.airway?.[item.key]);
    if (!label) continue;
    // English writes the choice in small letters after the item; another language keeps its own spelling.
    airway.push(
      item.key === 'mallampati'
        ? t('Mallampati {choice}', { choice: word(label) })
        : `${word(item.label)}: ${translated ? word(label) : label.toLowerCase()}`,
    );
  }
  const airwayNote = asText(row.airway?.[ASSESSMENT_NOTE_KEY]).trim();
  if (airwayNote) airway.push(value(airwayNote));
  lines.push({ label: t('Airway'), value: airway.length > 0 ? airway.join(' · ') : t('not recorded') });

  lines.push({ label: t('Last solid food'), value: fastingText(row.lastSolidsAt, row.happenedAt, i18n) });
  lines.push({ label: t('Last clear fluid'), value: fastingText(row.lastClearFluidsAt, row.happenedAt, i18n) });

  const yes = HISTORY_ITEMS.filter((i) => row.history?.[i.key] === 'yes').map((i) => word(i.label));
  const no = HISTORY_ITEMS.filter((i) => row.history?.[i.key] === 'no').map((i) => word(i.label));
  const history: string[] = [];
  if (yes.length > 0) history.push(t('Yes: {items}', { items: yes.join(', ') }));
  if (no.length > 0) history.push(t('No: {items}', { items: no.join(', ') }));
  const historyNote = asText(row.history?.[ASSESSMENT_NOTE_KEY]).trim();
  if (historyNote) history.push(value(historyNote));
  lines.push({ label: t('History'), value: history.length > 0 ? history.join(' · ') : t('not recorded') });

  lines.push({ label: t('Plan'), value: planShown(row.plan, i18n) || t('not recorded') });
  lines.push({ label: t('Consent'), value: row.consentNoted ? t('Noted') : t('Not noted') });
  if (row.note?.trim()) lines.push({ label: t('Note'), value: row.note.trim() });
  return lines;
}

/** "Ready · Dr Omar Farouk, 19 Dec 2026 14:05" or "Not ready · …". */
export function readyLine(row: Pick<AnesthesiaAssessmentRow, 'ready' | 'authorName' | 'happenedAt'>, i18n: I18n = RECORD_ENGLISH): string {
  const who = [row.authorName?.trim(), dayAndClock(row.happenedAt, i18n)].filter(Boolean).join(', ');
  return `${i18nFor(i18n).word(row.ready ? READY_LABEL : NOT_READY_LABEL)}${who ? ` · ${who}` : ''}`;
}

// --- The words of the form and of the card ---
// The words the phone's form and card are drawn with, each the same text the web chart shows
// (a test reads the web's files and holds them together). A screen adds layout, never wording.
// Told the reader, a builder answers in that reader's language; left out, the record's English.

export function assessmentWords(i18n: I18n = RECORD_ENGLISH) {
  const { t } = i18nFor(i18n);
  return {
    section: t('Before: assessment'),
    openNew: t('New assessment'),
    openCorrection: t('Correct the assessment'),
    correctionKeeps: t('Saving makes a new assessment. The one before it stays on the record, struck through.'),
    fromChart: t('From the chart (shown here, not copied)'),
    asa: t('ASA class'),
    airway: t('Airway'),
    notRecorded: t('Not recorded'),
    airwayNote: t('Anything else about the airway'),
    fasting: t('Fasting'),
    lastSolids: t('Last solid food'),
    lastClearFluids: t('Last clear fluid'),
    history: t('History'),
    historyHint: t('+ for yes, − for no. Leave an item alone when it was not asked.'),
    historyNote: t('Anything else in the history'),
    plan: t('Plan'),
    technique: t('Technique'),
    notDecided: t('Not decided'),
    planNote: t('More about the plan'),
    consent: t('Consent noted'),
    note: t('Note'),
    readyQuestion: t('Ready for anesthesia?'),
    readyKept: t('Your name and the time are kept with it.'),
    saveNew: t('Save the assessment'),
    saveCorrection: t('Save the correction'),
    cancel: t('Cancel'),
    saveFailed: t('The assessment could not be saved.'),
    heading: t('Assessment'),
    newest: t('The newest assessment'),
    earlier: t('An earlier assessment'),
    none: t('No assessment yet.'),
    hideEarlier: t('Hide the earlier ones'),
  };
}

export type AssessmentWords = ReturnType<typeof assessmentWords>;

/** The record's own English: what tests compare. */
export const ASSESSMENT_WORDS: AssessmentWords = assessmentWords();

/** The two signs of a history item, in the order the form draws them. */
export const HISTORY_SIGNS: readonly { answer: PlusMinus; sign: string }[] = [
  { answer: 'yes', sign: '+' },
  { answer: 'no', sign: '\u2212' },
];

/** What a sign of a history item is called aloud: "Heart disease: yes". */
export function historyAnswerLabel(itemLabel: string, answer: PlusMinus, i18n: I18n = RECORD_ENGLISH): string {
  const { t, word } = i18nFor(i18n);
  return answer === 'yes' ? t('{item}: yes', { item: word(itemLabel) }) : t('{item}: no', { item: word(itemLabel) });
}

/** "Draft, not yet checked by a clinician: the wording of these lists." */
export function assessmentDraftLine(i18n: I18n = RECORD_ENGLISH): string {
  const { t, word } = i18nFor(i18n);
  return t('{draft}: the wording of these lists.', { draft: word(DRAFT_LABEL) });
}

/** The chart's weight as the form shows it: "Weight: 62 kg (measured 3 days ago)". */
export function assessmentWeightLine(weightLine: string, i18n: I18n = RECORD_ENGLISH): string {
  return i18nFor(i18n).t('Weight: {weight}', { weight: weightLine });
}

export function showEarlierLabel(count: number, i18n: I18n = RECORD_ENGLISH): string {
  return i18nFor(i18n).t('Show the earlier ones ({length})', { length: count });
}

/** "New assessment" or "Correct the assessment": the form's title and the button that opens it. */
export function assessmentOpenLabel(correcting: boolean, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  return correcting ? t('Correct the assessment') : t('New assessment');
}

/** An ASA choice as the form lists it: "II: Mild illness, daily life not limited". */
export function asaChoiceLabel(option: { numeral: string; label: string }, i18n: I18n = RECORD_ENGLISH): string {
  const { word, value } = i18nFor(i18n);
  return `${value(option.numeral)}: ${word(option.label)}`;
}

/**
 * Who wrote a stored assessment and when, and for a struck one who struck it:
 * "Dr Omar Farouk, 19 Dec 2026 14:05. Struck through by …, 19 Dec 2026 15:00: a newer assessment replaced it."
 */
export function assessmentByLine(
  row: Pick<AnesthesiaAssessmentRow, 'authorName' | 'happenedAt' | 'status' | 'struckByName' | 'struckAt'>,
  i18n: I18n = RECORD_ENGLISH,
): string {
  const { t, value } = i18nFor(i18n);
  const by = `${row.authorName ? value(row.authorName) : t('Unknown')}, ${dayAndClock(row.happenedAt, i18n)}.`;
  if (row.status !== 'entered_in_error') return by;
  // One sentence for each shape of "struck through by whom, when", so a translator can order it.
  const struck = { name: row.struckByName ?? '', when: row.struckAt ? dayAndClock(row.struckAt, i18n) : '' };
  const line = row.struckByName
    ? row.struckAt
      ? t('Struck through by {name}, {when}: a newer assessment replaced it.', struck)
      : t('Struck through by {name}: a newer assessment replaced it.', struck)
    : row.struckAt
      ? t('Struck through, {when}: a newer assessment replaced it.', struck)
      : t('Struck through: a newer assessment replaced it.');
  return `${by} ${line}`;
}
