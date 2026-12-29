// packages/shared/src/anesthesia/facts.ts
// Facts other screens read from the anesthesia record (round 2 of the plan): the key facts of
// the assessment before, what was given in theatre, a case's facts for the theatre list, and
// the text a procedure note is filled with. Pure: no React, no database.
//
// Every fact is something a person recorded, read back in the record's own words. Nothing here
// compares a value with a limit or a range, proposes or converts anything, or says whether a
// finding is good or bad. The only arithmetic is on the clock: how long since the start, how
// old a round is. "ASA class 4 or higher" is a filter on the class a person picked, nothing
// more. A struck entry is left out of every fact.
//
// DRAFT, NOT YET CHECKED BY A CLINICIAN, like the lists these words come from.
import type { AnesthesiaAssessmentRow, CaseRecordResponse, CaseStaffRole, CaseTemplateRow, SurgicalCaseRow } from './api';
import { FLUID_KINDS, STEP_LABELS, type DrugMark } from './catalog';
import { formatClock, formatDay, formatMinutes, isoAt, toMs } from './clock';
import { active, byHappened, latest } from './entries';
import { lastReadingLine } from './rounds';
import { stepTimes } from './steps';
import { doseText } from './summary';
import { caseTimers } from './timers';
import { fluidTotals, formatAmount } from './totals';
import {
  AIRWAY_EXPECTED_DIFFICULT_KEY,
  AIRWAY_ITEMS,
  HISTORY_ITEMS,
  asaClassText,
  expectedDifficultAirway,
  newestAssessment,
  type PlusMinus,
} from './webAssessment';
import { STAFF_ROLE_LABELS, missingOfCase, recordOf, recordReadAtMs, templateOfCase } from './webRecord';
import type { CaseDose, FluidKind, StepKind } from './types';

// --- The day of a case ---

/**
 * The day a case is listed under: the day the record's header and the chart's list of cases
 * show today (when the case was made). One place, so every fact names the same day.
 */
export function caseDay(c: Pick<SurgicalCaseRow, 'createdAt'>): string {
  return formatDay(c.createdAt);
}

// --- Key facts of the assessment before ---

export const NO_ASSESSMENT = 'No assessment';

/** An assessment is there, and it holds none of the facts listed here. */
export const NO_KEY_FACTS = 'Nothing to list from the assessment';

/** The form's answers that say there is nothing to tell: they are not listed. */
const NOTHING_TO_TELL: readonly string[] = ['normal', 'nothing'];

export interface KeyFact {
  /** The form's key of the item. */
  key: string;
  /** The finding in the form's own words. */
  text: string;
}

export interface KeyFacts {
  /** The assessment the facts are read from: the newest one that is not struck. */
  assessmentId: string | null;
  /** When that assessment was made (ISO). */
  assessedAt: string | null;
  /** "III" or "III E" as recorded; '' when no class was given. */
  asa: string;
  /**
   * Each airway finding that is not "Normal" or "Nothing to note". The tick "Airway expected to
   * be difficult" is listed when it was answered yes; a no is not a finding and is not listed.
   */
  airway: KeyFact[];
  /**
   * The tick as a person gave it: 'yes', 'no', or null when the assessment has no answer for it.
   * Null says nothing: it is never read as "no". Nothing here works the tick out from a finding.
   */
  expectedDifficultAirway: PlusMinus | null;
  /** The history items answered yes. */
  history: KeyFact[];
  /** All of it on one line: "ASA III · Mallampati III · Mouth opening limited · Diabetes". */
  line: string;
}

type AssessmentFacts = Pick<
  AnesthesiaAssessmentRow,
  'id' | 'happenedAt' | 'enteredAt' | 'status' | 'asaClass' | 'asaEmergency' | 'airway' | 'history'
>;

/** An answer as text. A phone may keep a class as a number (2), a form as text ("2"). */
const answerText = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

function airwayText(item: (typeof AIRWAY_ITEMS)[number], optionLabel: string): string {
  // "III: only the base of the uvula seen" is listed by its class, as a chart names it.
  if (item.key === 'mallampati') return `Mallampati ${optionLabel.split(':')[0].trim()}`;
  // The teeth answers are whole phrases ("Loose teeth").
  if (item.key === 'teeth') return optionLabel;
  // The tick is listed by its own label, and only when it was answered yes.
  if (item.key === AIRWAY_EXPECTED_DIFFICULT_KEY) return item.label;
  return `${item.label} ${optionLabel.toLowerCase()}`;
}

/**
 * The key facts of a patient's assessments: read from the newest one that is not struck. A
 * Mallampati class is listed whenever one was recorded (the form calls none of them normal).
 */
export function keyFacts(assessments: readonly AssessmentFacts[]): KeyFacts {
  const row = newestAssessment(assessments);
  if (!row) {
    return { assessmentId: null, assessedAt: null, asa: '', airway: [], expectedDifficultAirway: null, history: [], line: NO_ASSESSMENT };
  }

  const asa = asaClassText(row);
  const airway: KeyFact[] = [];
  for (const item of AIRWAY_ITEMS) {
    const answer = answerText(row.airway?.[item.key]);
    const option = item.options.find((o) => o.value === answer);
    if (!option || NOTHING_TO_TELL.includes(option.value)) continue;
    if (item.key === AIRWAY_EXPECTED_DIFFICULT_KEY && option.value !== 'yes') continue;
    airway.push({ key: item.key, text: airwayText(item, option.label) });
  }
  const history: KeyFact[] = HISTORY_ITEMS.filter((i) => row.history?.[i.key] === 'yes').map((i) => ({ key: i.key, text: i.label }));

  const parts = [asa ? `ASA ${asa}` : '', ...airway.map((f) => f.text), ...history.map((f) => f.text)].filter(Boolean);
  return {
    assessmentId: row.id,
    assessedAt: row.happenedAt,
    asa,
    airway,
    expectedDifficultAirway: expectedDifficultAirway(row),
    history,
    line: parts.length > 0 ? parts.join(' · ') : NO_KEY_FACTS,
  };
}

/**
 * The assessment a case reads: the newest one made for this case, else the patient's newest
 * (the same choice the case view makes).
 */
export function assessmentOfCase<T extends AssessmentFacts>(caseAssessments: readonly T[], patientAssessments: readonly T[] = []): T | null {
  return newestAssessment(caseAssessments) ?? newestAssessment(patientAssessments);
}

// --- Given in theatre ---

export type TheatreDose = Pick<CaseDose, 'id' | 'happenedAt' | 'enteredAt' | 'status' | 'drug' | 'dose' | 'unit' | 'route'>;

export interface TheatreDoseLine {
  id: string;
  /** When it was given (ISO), and the same as a clock time. */
  happenedAt: string;
  time: string;
  drug: string;
  /** Dose and unit as typed: "50 mg". Never converted. */
  amount: string;
  route: string | null;
  /** "Ketamine 50 mg IV", as the record writes a dose. */
  text: string;
}

export interface TheatreCaseDoses {
  caseId: string;
  operation: string;
  /** The case's day, as the record shows it. */
  day: string;
  lines: TheatreDoseLine[];
}

/**
 * What was given in theatre: one line per dose that is not struck, under its case and the
 * case's day. Newest case first; within a case, in the order given. A case with no dose left
 * is not listed. Nothing is added up and no unit is converted.
 */
export function givenInTheatre(
  cases: readonly { case: Pick<SurgicalCaseRow, 'id' | 'operation' | 'createdAt'>; doses: readonly TheatreDose[] }[],
): TheatreCaseDoses[] {
  return cases
    .map((c, index) => ({ c, index, ms: toMs(c.case.createdAt) ?? 0 }))
    .sort((a, b) => b.ms - a.ms || a.index - b.index)
    .map(({ c }) => ({
      caseId: c.case.id,
      operation: c.case.operation,
      day: caseDay(c.case),
      lines: byHappened(active(c.doses)).map((d) => ({
        id: d.id,
        happenedAt: d.happenedAt,
        time: formatClock(d.happenedAt),
        drug: d.drug.trim(),
        amount: `${formatAmount(d.dose)} ${d.unit.trim()}`,
        route: d.route?.trim() || null,
        text: doseText(d),
      })),
    }))
    .filter((group) => group.lines.length > 0);
}

/** What GET /api/anesthesia/given sends: per case, the doses that are not struck, as charted. */
export interface GivenInTheatreSource {
  case: Pick<SurgicalCaseRow, 'id' | 'operation' | 'createdAt'>;
  doses: TheatreDose[];
}

export interface GivenInTheatreResponse {
  cases: GivenInTheatreSource[];
}

/**
 * The rows the "Given in theatre" list is drawn from: the fields it shows and nothing else, a
 * struck dose left out, a case with no dose left out. The screen words them with
 * givenInTheatre(), on the reader's own clock.
 */
export function givenInTheatreRows(
  cases: readonly { case: Pick<SurgicalCaseRow, 'id' | 'operation' | 'createdAt'>; doses: readonly TheatreDose[] }[],
): GivenInTheatreSource[] {
  return cases
    .map((c) => ({
      case: { id: c.case.id, operation: c.case.operation, createdAt: c.case.createdAt },
      doses: active(c.doses).map((d) => ({
        id: d.id,
        happenedAt: d.happenedAt,
        enteredAt: d.enteredAt,
        status: d.status,
        drug: d.drug,
        dose: d.dose,
        unit: d.unit,
        route: d.route,
      })),
    }))
    .filter((c) => c.doses.length > 0);
}

// --- A case's facts for the theatre list ---

/** The recorded class from which the theatre list names it. A filter on what a person picked. */
export const ASA_LISTED_FROM = 4;

export interface LastRoundFact {
  /** When the round was taken (ISO), and the same as a clock time. */
  at: string;
  time: string;
  /** The round's values as the now view writes them: "118/72 · pulse 76 · SpO2 98". */
  text: string;
  /** How long ago that was at the moment of reading. A value never goes without its age. */
  ageMs: number;
  age: string;
}

export interface ListFacts {
  /** The "Anesthesia start" step (ISO); null while it is not charted. */
  startedAt: string | null;
  /** Since anesthesia start, stopping at anesthesia end. Null before the start. */
  sinceStartMs: number | null;
  sinceStart: string | null;
  /** Who is charting now; null when nobody is. */
  chartingBy: string | null;
  /** How many lines the case's Missing list has. */
  missingCount: number;
  /** The ASA class as recorded, only when it is ASA_LISTED_FROM or higher; else null. */
  asa: string | null;
  /** The last round that is not struck, with its time and its age; null when there is none. */
  lastRound: LastRoundFact | null;
}

/**
 * What the theatre list says of one case, read from its record. Time since the start is read
 * from the charted "Anesthesia start" step, as the record's own clocks read it. A signed record
 * is read at its signature, a running one at `nowMs`.
 */
export function listFacts(input: {
  response: Pick<CaseRecordResponse, 'case' | 'events' | 'doses' | 'fluids' | 'readings' | 'checklists' | 'assessments'>;
  /** The organization's templates; empty means the built-in ones. */
  templates: readonly CaseTemplateRow[];
  /** The organization's drug list; empty means the built-in one. */
  drugs: readonly DrugMark[];
  patientAssessments?: readonly AnesthesiaAssessmentRow[];
  weightKg: number | null;
  nowMs: number;
}): ListFacts {
  const { response } = input;
  const c = response.case;
  const record = recordOf(response);
  const readAtMs = recordReadAtMs(c, input.nowMs);
  const timers = caseTimers(record, readAtMs);

  const assessment = assessmentOfCase(response.assessments, input.patientAssessments ?? []);
  const round = latest(record.readings);
  const roundMs = round ? toMs(round.happenedAt) : null;
  const ageMs = roundMs === null ? 0 : Math.max(0, readAtMs - roundMs);

  return {
    startedAt: timers.startMs === null ? null : isoAt(timers.startMs),
    sinceStartMs: timers.sinceStartMs,
    sinceStart: timers.sinceStartMs === null ? null : formatMinutes(timers.sinceStartMs),
    chartingBy: c.chartingUserName?.trim() || null,
    missingCount: missingOfCase({
      response,
      template: templateOfCase(c.templateKey, input.templates),
      drugs: input.drugs,
      weightKg: input.weightKg,
      nowMs: input.nowMs,
    }).length,
    asa: assessment && assessment.asaClass !== null && assessment.asaClass >= ASA_LISTED_FROM ? asaClassText(assessment) : null,
    lastRound: round
      ? { at: round.happenedAt, time: formatClock(round.happenedAt), text: lastReadingLine(round), ageMs, age: `${formatMinutes(ageMs)} ago` }
      : null,
  };
}

// --- The text "Fill from the case" writes into a procedure note ---

export const NOTE_FILL_HEADING = 'From the anesthesia record';

/** The steps whose times the note names, in order. */
const NOTE_STEPS: readonly StepKind[] = ['anesthesia_start', 'incision', 'surgery_end', 'anesthesia_end'];
/** The people the note names: the surgeon and whoever gave or watched the anesthetic. */
const NOTE_ROLES: readonly CaseStaffRole[] = ['surgeon', 'anesthesia_provider', 'watcher'];
/** Blood loss and what went in. */
const NOTE_FLUIDS: readonly FluidKind[] = ['fluid_in', 'blood_product', 'blood_loss'];

export interface ProcedureNoteFill {
  /** For the note's Procedure Name, when that is empty: the operation as the case names it. */
  procedureName: string;
  /** The lines for the note's Notes field, and the same joined into one text. */
  lines: string[];
  notes: string;
}

/**
 * The text a procedure note is filled with from one case: the day and the charted times, the
 * technique, the ASA class, the people by name, blood loss and fluids in. Only what was
 * charted gets a line. It is plain text the surgeon then edits; it keeps no link to the case.
 */
export function procedureNoteFill(input: {
  response: Pick<CaseRecordResponse, 'case' | 'staff' | 'events' | 'doses' | 'fluids' | 'readings' | 'checklists' | 'assessments'>;
  patientAssessments?: readonly AnesthesiaAssessmentRow[];
}): ProcedureNoteFill {
  const { response } = input;
  const c = response.case;
  const record = recordOf(response);
  const lines: string[] = [`${NOTE_FILL_HEADING}, ${caseDay(c)}`];

  const steps = stepTimes(record);
  const times = NOTE_STEPS.filter((s) => steps[s] !== undefined).map((s) => `${STEP_LABELS[s]} ${formatClock(steps[s])}`);
  if (times.length > 0) lines.push(times.join(' · '));

  if (c.technique.trim()) lines.push(`Technique: ${c.technique.trim()}`);

  const assessment = assessmentOfCase(response.assessments, input.patientAssessments ?? []);
  const asa = assessment ? asaClassText(assessment) : '';
  if (asa) lines.push(`ASA class: ${asa}`);

  for (const role of NOTE_ROLES) {
    const names: string[] = [];
    for (const s of [...response.staff].sort((a, b) => (toMs(a.fromAt) ?? 0) - (toMs(b.fromAt) ?? 0))) {
      const name = s.name.trim();
      if (s.role === role && s.status !== 'entered_in_error' && name && !names.includes(name)) names.push(name);
    }
    if (names.length > 0) lines.push(`${STAFF_ROLE_LABELS[role]}: ${names.join(', ')}`);
  }

  const sums = fluidTotals(record.fluids);
  for (const kind of FLUID_KINDS) {
    if (NOTE_FLUIDS.includes(kind.key) && sums[kind.key] > 0) lines.push(`${kind.total}: ${formatAmount(sums[kind.key])} ml`);
  }

  return { procedureName: c.operation.trim(), lines, notes: lines.join('\n') };
}

// --- Filling a procedure note from a case ---

/**
 * The cases a note can be filled from: the ones that have started (running, in recovery or
 * signed; a case the list only planned has nothing charted). Newest first.
 */
export function startedCases<T extends Pick<SurgicalCaseRow, 'status' | 'createdAt'>>(cases: readonly T[]): T[] {
  return cases
    .map((c, index) => ({ c, index, ms: toMs(c.createdAt) ?? 0 }))
    .filter(({ c }) => c.status !== 'planned')
    .sort((a, b) => b.ms - a.ms || a.index - b.index)
    .map(({ c }) => c);
}

/** One case in the pick list: "3 Mar 2026 · Made-up tibial nail". */
export function caseChoiceLabel(c: Pick<SurgicalCaseRow, 'operation' | 'createdAt'>): string {
  return [caseDay(c), c.operation.trim()].filter(Boolean).join(' · ');
}

/** The two fields of a procedure note that a fill may touch. */
export interface NoteFillTarget {
  procedureName: string;
  notes: string;
}

/**
 * True when the note's Notes already hold lines from this case's day: the block itself, or its
 * first line with the rest edited since. A fill then asks before it adds anything.
 */
export function noteHasCaseLines(notes: string, fill: Pick<ProcedureNoteFill, 'lines'>): boolean {
  const first = fill.lines[0]?.trim();
  return !!first && notes.split('\n').some((line) => line.trim() === first);
}

export interface NoteFillResult extends NoteFillTarget {
  /** Procedure Name was empty and now holds the operation. */
  nameFilled: boolean;
  /** The block was added to Notes. */
  notesAdded: boolean;
}

/**
 * Fills a procedure note from a case. Procedure Name is written only when it is empty. The block
 * goes under whatever Notes already holds, and only once: when Notes already has lines from this
 * case's day it is left alone, unless `again` says the person asked for the lines a second time.
 * Nothing else of the note is touched and nothing but text is written.
 */
export function fillNoteFromCase(note: NoteFillTarget, fill: ProcedureNoteFill, options: { again?: boolean } = {}): NoteFillResult {
  const nameFilled = note.procedureName.trim() === '' && fill.procedureName !== '';
  const notesAdded = fill.notes !== '' && (options.again === true || !noteHasCaseLines(note.notes, fill));
  const before = note.notes.trimEnd();
  return {
    procedureName: nameFilled ? fill.procedureName : note.procedureName,
    notes: notesAdded ? (before ? `${before}\n\n${fill.notes}` : fill.notes) : note.notes,
    nameFilled,
    notesAdded,
  };
}
