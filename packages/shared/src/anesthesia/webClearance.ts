// packages/shared/src/anesthesia/webClearance.ts
// The two clearances before surgery (plan D16): "Triage: cleared" and "Anesthesia: ready", and
// the organization's setting that says which of them a patient needs before the status
// "Pre-Op / Cleared" can be set. Pure: the server's routes and the web screens both ask here.
//
// The default setting is `triage`: the status works exactly as it did before this setting
// existed, and nothing here is asked. With the anesthesia beta feature off the setting always
// reads as `triage`.
//
//   GET  /api/anesthesia/clearance?patientId=   → PatientClearanceResponse
//   POST /api/anesthesia/clearance              SetTriageMarkRequest → PatientClearanceResponse
//   GET  /api/anesthesia/clearance-setting      → ClearanceSettingResponse
//   POST /api/anesthesia/clearance-setting      SetClearanceSettingRequest (admins)
//   GET  /api/org/profile                       carries `surgeryClearance` while the feature is on

import { TRIAGE } from '../user/accountTypes';
import type { I18n } from '../i18n';
import { RECORD_ENGLISH, i18nFor } from './reader';
import { dayAndClock } from './webAssessment';

export const SURGERY_CLEARANCE_RULES = ['triage', 'anesthesia', 'both'] as const;
export type SurgeryClearanceRule = (typeof SURGERY_CLEARANCE_RULES)[number];

/** Today's behaviour: triage clears a patient by setting the status. */
export const DEFAULT_SURGERY_CLEARANCE: SurgeryClearanceRule = 'triage';

export function isSurgeryClearanceRule(value: unknown): value is SurgeryClearanceRule {
  return typeof value === 'string' && (SURGERY_CLEARANCE_RULES as readonly string[]).includes(value);
}

/** A stored or received value, or the default for anything else (an older server sends none). */
export function surgeryClearanceOr(value: unknown): SurgeryClearanceRule {
  return isSurgeryClearanceRule(value) ? value : DEFAULT_SURGERY_CLEARANCE;
}

/** The setting from the organization profile. A profile without the field means the default. */
export function surgeryClearanceOf(profile: object | null | undefined): SurgeryClearanceRule {
  return surgeryClearanceOr((profile as { surgeryClearance?: unknown } | null | undefined)?.surgeryClearance);
}

export const SURGERY_CLEARANCE_OPTIONS: readonly { key: SurgeryClearanceRule; label: string; help: string }[] = [
  {
    key: 'triage',
    label: 'Triage only',
    help: 'A patient is cleared when someone sets the status to Pre-Op / Cleared. This is how it works without this setting.',
  },
  {
    key: 'anesthesia',
    label: 'Anesthesia only',
    help: 'The status can be set to Pre-Op / Cleared once the newest anesthesia assessment says Ready.',
  },
  {
    key: 'both',
    label: 'Both',
    help: 'The status can be set to Pre-Op / Cleared once triage has cleared the patient and the newest anesthesia assessment says Ready.',
  },
];

export function surgeryClearanceLabel(rule: SurgeryClearanceRule): string {
  return SURGERY_CLEARANCE_OPTIONS.find((o) => o.key === rule)?.label ?? rule;
}

// --- The status ---

export const NOT_CLEARED_STATUS = 'Pre-Op / Not Cleared';
export const CLEARED_STATUS = 'Pre-Op / Cleared';

/** Is the patient at "Pre-Op / Cleared" or further along? Anything unreadable counts as not. */
export function statusIsCleared(status: string | null | undefined): boolean {
  return typeof status === 'string' && status.trim() !== '' && status !== NOT_CLEARED_STATUS;
}

/**
 * Is this change the step the setting is about: a patient who is not cleared being set to
 * "Pre-Op / Cleared"? A new patient has no status yet (`from` null). Moving a patient back from
 * a later status is not asked about: they were cleared before.
 */
export function isMoveToCleared(from: string | null | undefined, to: unknown): boolean {
  return to === CLEARED_STATUS && !statusIsCleared(from);
}

// --- The two marks ---

export type ClearanceMark = 'triage' | 'anesthesia';

export const CLEARANCE_MARK_TEXT: Readonly<Record<ClearanceMark, { yes: string; no: string }>> = {
  triage: { yes: 'Triage: cleared', no: 'Triage: not cleared' },
  anesthesia: { yes: 'Anesthesia: ready', no: 'Anesthesia: not ready' },
};

/** Which marks the setting asks for before the status can be set to cleared. */
export function neededMarks(rule: SurgeryClearanceRule): ClearanceMark[] {
  if (rule === 'anesthesia') return ['anesthesia'];
  if (rule === 'both') return ['triage', 'anesthesia'];
  return ['triage'];
}

export interface ClearanceFacts {
  rule: SurgeryClearanceRule;
  /** The patient's status now. */
  status: string | null | undefined;
  /** The newest triage mark someone gave by hand: true, false (taken back), or null for none. */
  triageMark: boolean | null;
  /** Does the newest anesthesia assessment that is not struck say Ready? */
  anesthesiaReady: boolean;
}

/**
 * "Triage: cleared" keeps today's meaning: the status says cleared (or further along). Only when
 * the setting is `both` can triage also give its mark before the status moves, because the
 * status then waits for the anesthesia assessment.
 */
export function triageIsCleared(facts: Pick<ClearanceFacts, 'rule' | 'status' | 'triageMark'>): boolean {
  return statusIsCleared(facts.status) || (facts.rule === 'both' && facts.triageMark === true);
}

export const CLEARANCE_MISSING_CODE = 'clearance_missing';

/**
 * Who gives the triage mark by hand: the accounts the patient list lets set "Pre-Op / Cleared"
 * today (triage, coordinators) and admins. A doctor's part is the assessment.
 */
export const TRIAGE_MARK_ACCOUNT_TYPES: readonly string[] = [TRIAGE, 'Coordinator'];

export function canGiveTriageMark(accountType: string | null | undefined, isAdmin: boolean | null | undefined): boolean {
  return isAdmin === true || (typeof accountType === 'string' && TRIAGE_MARK_ACCOUNT_TYPES.includes(accountType));
}

export const TRIAGE_MARK_NOT_ALLOWED = 'Only triage staff and admins can give or take back the triage mark.';
export const TRIAGE_MARK_NOT_NEEDED =
  'The triage mark is given by hand only when the organization asks for both clearances. Set the status instead.';

export type ClearedMoveCheck =
  | { allowed: true; missing: [] }
  | { allowed: false; missing: ClearanceMark[]; message: string };

function joinWords(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** The sentence a person reads when the status can't be set to cleared yet. */
export function clearanceMissingMessage(missing: readonly ClearanceMark[]): string {
  const names = missing.map((m) => `"${CLEARANCE_MARK_TEXT[m].yes}"`);
  return `This patient can't be set to ${CLEARED_STATUS} yet. Missing: ${joinWords(names)}.`;
}

/**
 * May the status be set to "Pre-Op / Cleared" now? With the default setting always yes: setting
 * the status is the clearance, as before. Otherwise every mark the setting asks for must be in.
 */
export function checkMoveToCleared(facts: Pick<ClearanceFacts, 'rule' | 'triageMark' | 'anesthesiaReady'>): ClearedMoveCheck {
  if (facts.rule === 'triage') return { allowed: true, missing: [] };
  const missing: ClearanceMark[] = [];
  if (facts.rule === 'both' && facts.triageMark !== true) missing.push('triage');
  if (!facts.anesthesiaReady) missing.push('anesthesia');
  if (missing.length === 0) return { allowed: true, missing: [] };
  return { allowed: false, missing, message: clearanceMissingMessage(missing) };
}

// --- The routes ---

export interface TriageMarkState {
  cleared: boolean;
  /** True when it follows from the status, false when someone gave the mark by hand. */
  fromStatus: boolean;
  /** Who gave or took back the mark by hand last, and when (ISO). Null when nobody did. */
  markedByName: string | null;
  markedAt: string | null;
}

export interface AnesthesiaMarkState {
  ready: boolean;
  /** The newest assessment that is not struck, or null when there is none. */
  assessmentId: string | null;
  byName: string | null;
  /** When that assessment was made (ISO). */
  at: string | null;
}

export interface PatientClearanceResponse {
  rule: SurgeryClearanceRule;
  needed: ClearanceMark[];
  status: string | null;
  triage: TriageMarkState;
  anesthesia: AnesthesiaMarkState;
  /** What is still missing before the status can be set to cleared. Empty with the default setting. */
  missing: ClearanceMark[];
  /** Whether triage can give its mark by hand here: only with the setting `both`. */
  triageMarkByHand: boolean;
}

export interface SetTriageMarkRequest {
  patientId: string;
  cleared: boolean;
}

export interface ClearanceSettingResponse {
  rule: SurgeryClearanceRule;
  /** False while the anesthesia beta feature is off: the setting is kept but not applied. */
  applied: boolean;
}

export interface SetClearanceSettingRequest {
  rule: SurgeryClearanceRule;
}

/**
 * What a patient route answers when a status change to cleared was not made. A client that sent
 * the header `x-clearance-check: 1` gets it as a 409 with `code: 'clearance_missing'`; any other
 * client (an older phone) gets its other changes saved, the status left as it was, and this
 * beside the patient in a 200 answer.
 */
export interface ClearanceRefusal {
  code: typeof CLEARANCE_MISSING_CODE;
  error: string;
  missing: ClearanceMark[];
  rule: SurgeryClearanceRule;
}

export function clearanceRefusal(rule: SurgeryClearanceRule, check: Extract<ClearedMoveCheck, { allowed: false }>): ClearanceRefusal {
  return { code: CLEARANCE_MISSING_CODE, error: check.message, missing: check.missing, rule };
}

/** Reads a refusal out of a route's answer body, whichever of the two ways it came. */
export function clearanceRefusalOf(body: unknown): ClearanceRefusal | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { code?: unknown; clearance?: unknown };
  const found = (b.code === CLEARANCE_MISSING_CODE ? b : b.clearance) as Partial<ClearanceRefusal> | null | undefined;
  if (!found || typeof found !== 'object' || found.code !== CLEARANCE_MISSING_CODE) return null;
  const missing = Array.isArray(found.missing)
    ? found.missing.filter((m): m is ClearanceMark => m === 'triage' || m === 'anesthesia')
    : [];
  return {
    code: CLEARANCE_MISSING_CODE,
    error: typeof found.error === 'string' && found.error ? found.error : clearanceMissingMessage(missing),
    missing,
    rule: surgeryClearanceOr(found.rule),
  };
}

export function validateSetClearanceSetting(
  body: unknown,
): { ok: true; value: SetClearanceSettingRequest } | { ok: false; error: string } {
  const rule = (body as { rule?: unknown } | null)?.rule;
  if (!isSurgeryClearanceRule(rule)) {
    return { ok: false, error: `rule must be one of: ${SURGERY_CLEARANCE_RULES.join(', ')}.` };
  }
  return { ok: true, value: { rule } };
}

// --- The two marks as a screen shows them ---
// The sentences the phone draws the marks with, each the same text the web chart shows (a test
// reads the web's file and holds them together). Both screens read a PatientClearanceResponse
// the server made; nothing here decides a mark. Told the reader, a builder answers in that
// reader's language; left out, the record's English.

export function clearanceWords(i18n: I18n = RECORD_ENGLISH) {
  const { t } = i18nFor(i18n);
  return {
    title: t('Clearances before surgery'),
    notAsked: t('Not asked for before surgery here.'),
  };
}

export const CLEARANCES_TITLE = clearanceWords().title;
export const CLEARANCE_NOT_ASKED = clearanceWords().notAsked;

/** A patient's status in the reader's language. The screen gives its own reader of that list. */
export type StatusWord = (status: string) => string;
const asStored: StatusWord = (status) => status;

/** "Status: Pre-Op / Not Cleared", or "Status: not set". */
export function clearanceStatusLine(status: string | null, i18n: I18n = RECORD_ENGLISH, statusWord: StatusWord = asStored): string {
  const { t } = i18nFor(i18n);
  return status ? t('Status: {status}', { status: statusWord(status) }) : t('Status: not set');
}

export interface ClearanceMarkView {
  mark: ClearanceMark;
  yes: boolean;
  /** "Triage: cleared", "Anesthesia: not ready", … */
  text: string;
  /** Where the mark comes from: the status, who gave it and when, or the newest assessment. */
  detail: string;
  /** False when the organization's setting does not ask for this mark before surgery. */
  asked: boolean;
}

/** The two marks in the order every screen shows them: triage, then anesthesia. */
export function clearanceMarkViews(clearance: PatientClearanceResponse, i18n: I18n = RECORD_ENGLISH): ClearanceMarkView[] {
  const { t, word } = i18nFor(i18n);
  const { triage, anesthesia, needed } = clearance;
  // One sentence for each shape, so a translator can order it.
  const marked = { name: triage.markedByName ?? '', when: triage.markedAt ? dayAndClock(triage.markedAt, i18n) : '' };
  const triageDetail = triage.fromStatus
    ? t('From the status.')
    : triage.markedAt
      ? triage.cleared
        ? triage.markedByName
          ? t('Given by {name}, {when}.', marked)
          : t('Given, {when}.', marked)
        : triage.markedByName
          ? t('Taken back by {name}, {when}.', marked)
          : t('Taken back, {when}.', marked)
      : t('Not given yet.');
  const assessed = { name: anesthesia.byName ?? '', when: dayAndClock(anesthesia.at, i18n) };
  const anesthesiaDetail = anesthesia.assessmentId
    ? anesthesia.byName
      ? t('Newest assessment by {name}, {when}.', assessed)
      : t('Newest assessment, {when}.', assessed)
    : t('No assessment yet.');
  return [
    {
      mark: 'triage',
      yes: triage.cleared,
      text: word(triage.cleared ? CLEARANCE_MARK_TEXT.triage.yes : CLEARANCE_MARK_TEXT.triage.no),
      detail: triageDetail,
      asked: needed.includes('triage'),
    },
    {
      mark: 'anesthesia',
      yes: anesthesia.ready,
      text: word(anesthesia.ready ? CLEARANCE_MARK_TEXT.anesthesia.yes : CLEARANCE_MARK_TEXT.anesthesia.no),
      detail: anesthesiaDetail,
      asked: needed.includes('anesthesia'),
    },
  ];
}

/**
 * What the organization asks for and what is still missing, as one sentence. Null with the
 * default setting, where the status alone is the clearance and there is nothing to say.
 */
export function clearanceRuleLine(clearance: PatientClearanceResponse, i18n: I18n = RECORD_ENGLISH, statusWord: StatusWord = asStored): string | null {
  const { t, word, translated } = i18nFor(i18n);
  const { rule, missing, triage } = clearance;
  if (rule === 'triage') return null;
  const past = clearance.status !== null && triage.fromStatus;
  const ruleLabel = surgeryClearanceLabel(rule);
  const status = statusWord(CLEARED_STATUS);
  // The marks still missing, by name: one, or two joined as the reader's language joins them.
  const names = missing.map((m) => word(CLEARANCE_MARK_TEXT[m].yes));
  const marks = names.length === 2 ? t('"{first}" and "{second}"', { first: names[0], second: names[1] }) : names.map((n) => `"${n}"`).join(' and ');
  const rest = past
    ? t('The patient is past this step.')
    : missing.length > 0
      ? t('Still missing before the status can be set to {status}: {marks}.', { status, marks })
      : t('Everything asked for is in. The status can now be set to {status}.', { status });
  return `${t('This organization asks for: {rule}.', { rule: translated ? word(ruleLabel) : ruleLabel.toLowerCase() })} ${rest}`;
}
