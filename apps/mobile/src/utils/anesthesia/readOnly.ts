// apps/mobile/src/utils/anesthesia/readOnly.ts
// What other screens of the phone read from the anesthesia record (round 2 of the plan, the
// phone's twin of the web's three read-only pieces): the assessment's key facts on an open
// case, "Given in theatre" in the chart's Medications, and the text "Fill from the case" writes
// into a procedure note. Pure: the reads are run by hooks/useAnesthesiaReadOnly.ts and
// services/anesthesiaCases.ts.
//
// Read only. Every word comes from @firstline/shared/anesthesia (facts.ts), the file the web
// reads too, so both say the same thing in the same order. Nothing here compares a value with a
// limit, adds anything up, converts a unit or proposes a dose. A struck entry is left out, as
// the shared rules leave it out.
//
// The phone reads its own synced tables, so all of it works without a connection for the charts
// this phone holds. A change the server refused is not in those tables (it is kept apart, see
// unsent.ts) and is not read here: the case's own screens mark it "Not on the server".
import {
  ANESTHESIA_TABLES,
  assessmentOfCase,
  caseChoiceLabel,
  caseDay,
  givenInTheatre,
  keyFacts,
  procedureNoteFill,
  startedCases,
  type AnesthesiaAssessmentRow,
  type EntryStatus,
  type KeyFacts,
  type ProcedureNoteFill,
  type TheatreCaseDoses,
} from '@firstline/shared/anesthesia';
import {
  CASE_SQL,
  STAFF_SQL,
  caseFromRow,
  checklistsFromRows,
  dosesFromRows,
  entriesSql,
  eventsFromRows,
  flag,
  fluidsFromRows,
  json,
  num,
  readingsFromRows,
  staffFromRows,
  text,
  type PhoneCase,
  type PhoneDose,
  type Row,
} from './rows';

// --- Reads (single-table selects, no ORDER BY on a time: entries are sorted in code) ---

export const PATIENT_ASSESSMENTS_SQL = `SELECT * FROM ${ANESTHESIA_TABLES.ASSESSMENTS} WHERE patient_id = ?`;
export const PATIENT_DOSES_SQL = `SELECT * FROM ${ANESTHESIA_TABLES.DOSES} WHERE patient_id = ?`;

// --- The assessment before ---

/** An assessment as the phone holds it: what the key facts and the note's ASA line read. */
export interface PhoneAssessment {
  id: string;
  /** The case it was made for; null for one made before any case. */
  caseId: string | null;
  happenedAt: string;
  enteredAt: string;
  status: EntryStatus;
  /** 1 to 6, or null when no class was given. */
  asaClass: number | null;
  asaEmergency: boolean;
  /** The form's answers as stored (item → answer). */
  airway: Record<string, unknown>;
  history: Record<string, unknown>;
}

/** Never throws: a row that cannot be read is dropped. */
export function assessmentsFromRows(rows: readonly Row[] | undefined): PhoneAssessment[] {
  const out: PhoneAssessment[] = [];
  for (const row of rows ?? []) {
    const id = text(row.id);
    const happenedAt = text(row.happened_at);
    if (!id || !happenedAt) continue;
    const answers = (v: unknown) => {
      const read = json<Record<string, unknown>>(v, {});
      return Array.isArray(read) ? {} : read;
    };
    out.push({
      id,
      caseId: text(row.case_id),
      happenedAt,
      enteredAt: text(row.entered_at) ?? happenedAt,
      status: row.status === 'entered_in_error' ? 'entered_in_error' : 'final',
      asaClass: num(row.asa_class),
      asaEmergency: flag(row.asa_emergency),
      airway: answers(row.airway),
      history: answers(row.history),
    });
  }
  return out;
}

// --- Key facts on the open case ---

/** What stands before the line. The web's words (KeyFacts.tsx). */
export const KEY_FACTS_LABEL = 'Key facts from the assessment';

/**
 * The key facts an open case shows: read from the newest assessment made for this case that is
 * not struck, else from the patient's newest (the choice the web's case view makes). No
 * assessment: "No assessment".
 */
export function keyFactsOfCase(caseId: string, patientAssessments: readonly PhoneAssessment[]): KeyFacts {
  const chosen = assessmentOfCase(
    patientAssessments.filter((a) => a.caseId === caseId),
    patientAssessments,
  );
  return keyFacts(chosen ? [chosen] : []);
}

// --- Given in theatre ---

/** The web's words (Medications/GivenInTheatre.tsx). */
export const GIVEN_TITLE = 'Given in theatre';
export const GIVEN_INTRO = 'Read from the anesthesia record. These are not prescriptions or medication orders.';
export const GIVEN_EMPTY = 'Nothing charted in theatre.';
export const GIVEN_LOADING = 'Loading what was given in theatre…';
export const GIVEN_NO_ROUTE = 'Route not recorded';
/**
 * The phone's own sentence: it reads its own copy of the chart, and a chart it does not hold
 * has nothing to read. That is not "nothing was given".
 */
export const GIVEN_NOT_ON_PHONE =
  'This chart is not on this phone, so what was given in theatre cannot be shown here. This does not mean nothing was given.';

/**
 * What was given in theatre, from the patient's cases and doses on this phone: one line per
 * dose that is not struck, under its case and the case's day, newest case first. A case with no
 * dose left is not listed. A dose whose case is not on the phone is not listed either.
 */
export function givenInTheatreOnPhone(cases: readonly PhoneCase[], doses: readonly PhoneDose[]): TheatreCaseDoses[] {
  return givenInTheatre(
    cases.map((c) => ({
      case: { id: c.id, operation: c.operation, createdAt: c.createdAt },
      doses: doses.filter((d) => d.caseId === c.id),
    })),
  );
}

// --- Fill from the case ---

/** The web's words (PatientNotes/forms/FillFromCase.tsx). */
export const FILL_BUTTON = 'Fill from the case';
export const FILL_PICK = 'Which case?';
export const FILL_KEEPS_NO_LINK = 'Read it over and edit it like any text. The note keeps no link to the case.';
export const FILL_AGAIN = 'Add them again';
export const FILL_LEAVE = 'Leave the note as it is';
export const FILL_FAILED = 'The case could not be read. Nothing in the note was changed.';
/** The phone's own sentence, for a case that is not (or no longer) in this phone's copy. */
export const FILL_NOT_ON_PHONE = 'This case is not on this phone. Nothing in the note was changed.';

export const fillDoneMessage = (day: string, nameFilled: boolean) =>
  nameFilled
    ? `Procedure Name and Notes filled from the case of ${day}.`
    : `Notes filled from the case of ${day}. Procedure Name was left as it is.`;
export const fillAskMessage = (day: string) => `The Notes already have lines from the case of ${day}. Nothing was added.`;

export interface FillChoice {
  id: string;
  label: string;
}

/** The cases a note can be filled from: the ones that have started, newest first. */
export function fillChoices(cases: readonly PhoneCase[]): FillChoice[] {
  return startedCases(cases).map((c) => ({ id: c.id, label: caseChoiceLabel(c) }));
}

/** The reads one fill needs: the case, the people on it, what was charted, the assessments. */
export const NOTE_CASE_READS = {
  case: CASE_SQL,
  staff: STAFF_SQL,
  events: entriesSql('events'),
  doses: entriesSql('doses'),
  fluids: entriesSql('fluids'),
  readings: entriesSql('readings'),
  checklists: entriesSql('checklists'),
} as const;

/** The rows of one case as the phone's tables hold them, and the patient's assessments. */
export interface NoteCaseRows {
  case: readonly Row[];
  staff: readonly Row[];
  events: readonly Row[];
  doses: readonly Row[];
  fluids: readonly Row[];
  readings: readonly Row[];
  checklists: readonly Row[];
  assessments: readonly Row[];
}

export interface NoteCaseFill {
  /** The case's day, for the sentence that says what was done. */
  day: string;
  fill: ProcedureNoteFill;
}

type FillInput = Parameters<typeof procedureNoteFill>[0];

/**
 * The text a procedure note is filled with, from one case's rows on this phone. Null when the
 * case is not among them (the phone does not hold it): nothing is filled then.
 *
 * The shared rule (procedureNoteFill) is typed for the server's rows. It reads only what the
 * phone's rows carry too: the operation, technique and day of the case; each person's name,
 * role, start and status; the steps, the fluids; the ASA class. So the phone's rows are handed
 * to it as they are.
 */
export function noteFillFromRows(caseId: string, rows: NoteCaseRows): NoteCaseFill | null {
  const anesCase = caseFromRow(rows.case.find((r) => r.id === caseId));
  if (!anesCase) return null;
  const assessments = assessmentsFromRows(rows.assessments);
  const response = {
    case: anesCase,
    staff: staffFromRows(rows.staff),
    events: eventsFromRows(rows.events),
    doses: dosesFromRows(rows.doses),
    fluids: fluidsFromRows(rows.fluids),
    readings: readingsFromRows(rows.readings),
    checklists: checklistsFromRows(rows.checklists),
    assessments: assessments.filter((a) => a.caseId === caseId),
  } as unknown as FillInput['response'];
  const fill = procedureNoteFill({ response, patientAssessments: assessments as unknown as AnesthesiaAssessmentRow[] });
  return { day: caseDay(anesCase), fill };
}
