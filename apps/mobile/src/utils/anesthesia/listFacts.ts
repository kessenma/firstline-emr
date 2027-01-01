// apps/mobile/src/utils/anesthesia/listFacts.ts
// The line a running or recovering case carries on the phone's Theatre list and My cases: what
// the anesthesia record says of the case right now (round 2 of the plan, the phone's twin of the
// web's line). Pure: the reads are run by hooks/useAnesthesiaListFacts.ts.
//
// Read only. Every word and the order come from @firstline/shared/anesthesia (listFacts in
// facts.ts, listFactsLine in listLine.ts), the functions the web's route and row use too.
// Nothing here compares a value with a limit, adds anything up, proposes anything, or marks,
// sorts or leaves out a case because of a reading or an age.
//
// Two sources, never mixed for one case:
//   - a record this phone holds (it holds the chart) is read from the phone's own rows, so its
//     line is there without a connection. The last round follows the mission's synced setting;
//   - any other case is answered by GET /api/anesthesia/list-facts, which decides who may read
//     what and has already taken the last round out where the mission leaves it off. Nothing
//     is put back into its answer.
import {
  assessmentOfCase,
  carriesListFacts,
  listAirwayFact,
  listFacts,
  missionAnesthesiaSettingsOf,
  type AnesthesiaAssessmentRow,
  type CaseListFacts,
  type ListFactsResponse,
} from '@firstline/shared/anesthesia';
import { displayTimeZone, isValidTimeZone, scopeKeyOf } from '@firstline/shared/my-cases';
import { deviceZone, formatClock, type TimePrefs } from '../myCases/dayTimes';
import { leadLabelOnMission, type MissionMarker } from '../myCases/leadMarkers';
import { WEIGHT_CODE, chartWeight } from './chartFacts';
import { drugMarksFromRows } from './lists';
import { assessmentsFromRows } from './readOnly';
import {
  ANES_TABLES,
  caseFromRow,
  checklistsFromRows,
  dosesFromRows,
  eventsFromRows,
  fluidsFromRows,
  json,
  readingsFromRows,
  staffingAsStored,
  text,
  type Row,
} from './rows';

// --- Which cases, and what is asked ---

/** What a list hands over of each case it shows: its own row, nothing of the record. */
export interface ListedCase {
  id: string;
  patientId: string;
  missionId: string | null;
  status?: string | null;
  cancelledAt?: unknown;
  plannedOn?: string | null;
  startedAt?: string | null;
}

/** The shown cases that carry the line (started, not signed, not cancelled), each once. */
export function casesWithLine<T extends ListedCase>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((c) => carriesListFacts(c) && !seen.has(c.id) && !!seen.add(c.id));
}

/** `?, ?, ?` for `n` values (at least one, so the SQL stays valid; an unused one matches nothing). */
const marks = (n: number) => Array.from({ length: Math.max(1, n) }, () => '?').join(', ');
/** The values for `marks`: the ids, or one that matches no row. */
export const inValues = (ids: readonly string[]): string[] => (ids.length ? [...ids] : ['']);

/** Which of these patients' charts this phone holds: the question every chart screen asks. */
export const heldChartsSql = (n: number) => `SELECT id FROM patients WHERE id IN (${marks(n)})`;
export const casesSql = (n: number) => `SELECT * FROM ${ANES_TABLES.CASES} WHERE id IN (${marks(n)})`;
export const entriesOfCasesSql = (table: string, n: number) => `SELECT * FROM ${table} WHERE case_id IN (${marks(n)})`;
export const assessmentsOfPatientsSql = (n: number) => `SELECT * FROM ${ANES_TABLES.ASSESSMENTS} WHERE patient_id IN (${marks(n)})`;
export const typedWeightsSql = (n: number) => `SELECT id, weight_value, weight_unit FROM patients WHERE id IN (${marks(n)})`;
export const weightReadingsSql = (n: number) => `SELECT patient_id, value_num, unit, effective_at FROM patient_observations
  WHERE patient_id IN (${marks(n)}) AND code = '${WEIGHT_CODE}' AND (status IS NULL OR status != 'entered_in_error')`;
export const MISSION_SETTINGS_SQL = 'SELECT scope_key, mission_id, list_last_round FROM mission_anesthesia_settings';

/** The rows the phone read for the records it holds. */
export interface HeldRows {
  cases: readonly Row[] | undefined;
  events: readonly Row[] | undefined;
  doses: readonly Row[] | undefined;
  fluids: readonly Row[] | undefined;
  readings: readonly Row[] | undefined;
  checklists: readonly Row[] | undefined;
  /** Every assessment of the cases' patients. */
  assessments: readonly Row[] | undefined;
  /** The weight typed on Patient Info, per patient. */
  typedWeights: readonly Row[] | undefined;
  weightReadings: readonly Row[] | undefined;
  /** The organization's templates and drug list (all rows; none means the built-in ones). */
  templates: readonly Row[] | undefined;
  drugs: readonly Row[] | undefined;
  /** Every mission's Anesthesia settings row on this phone. */
  missionSettings: readonly Row[] | undefined;
}

type FactsInput = Parameters<typeof listFacts>[0];

/** The organization's template rows as the shared reader takes them, retired ones too. */
function templateRows(rows: readonly Row[] | undefined): FactsInput['templates'] {
  const out: { key: string; name: string; steps: string[]; reminders: string[] }[] = [];
  const list = (v: unknown) => {
    const read = json<unknown[]>(v, []);
    return Array.isArray(read) ? read.filter((s): s is string => typeof s === 'string' && s !== '') : [];
  };
  for (const row of rows ?? []) {
    const key = text(row.key);
    if (key) out.push({ key, name: text(row.name) ?? key, steps: list(row.steps), reminders: list(row.reminders) });
  }
  return out as unknown as FactsInput['templates'];
}

/** Whether a mission's settings show the last round on the list (no row: the shared default). */
export function lastRoundShownFor(missionSettings: readonly Row[] | undefined, missionId: string | null): boolean {
  const key = scopeKeyOf(missionId);
  const row = (missionSettings ?? []).find((r) => (text(r.scope_key) ?? scopeKeyOf(text(r.mission_id))) === key);
  return missionAnesthesiaSettingsOf(row ?? null).listLastRound;
}

/**
 * The facts of the listed cases whose record this phone holds, read from its own rows. A case
 * whose row is not among them (the phone does not hold it, or it has not arrived yet) is not in
 * the answer. The shared reader is typed for the server's rows; it reads only what the phone's
 * rows carry too, so they are handed to it as they are.
 */
export function heldListFacts(input: {
  listed: readonly ListedCase[];
  rows: HeldRows;
  markers: readonly MissionMarker[];
  nowMs: number;
}): Map<string, CaseListFacts> {
  const { rows } = input;
  const out = new Map<string, CaseListFacts>();
  const assessments = assessmentsFromRows(rows.assessments);
  // The mapper keeps no patient, so each assessment's patient is looked up by its id.
  const patientOfAssessment = new Map((rows.assessments ?? []).map((r) => [text(r.id), text(r.patient_id)]));
  const events = eventsFromRows(rows.events);
  const doses = dosesFromRows(rows.doses);
  const fluids = fluidsFromRows(rows.fluids);
  const readings = readingsFromRows(rows.readings);
  const checklists = checklistsFromRows(rows.checklists);
  const templates = templateRows(rows.templates);
  const drugs = drugMarksFromRows(rows.drugs);

  for (const item of input.listed) {
    const row = (rows.cases ?? []).find((r) => r.id === item.id);
    const anesCase = caseFromRow(row);
    if (!row || !anesCase) continue;
    const ofPatient = assessments.filter((a) => patientOfAssessment.get(a.id) === anesCase.patientId);
    const ofCase = ofPatient.filter((a) => a.caseId === anesCase.id);
    const weight = chartWeight(
      (rows.typedWeights ?? []).find((r) => r.id === anesCase.patientId) ?? null,
      (rows.weightReadings ?? []).filter((r) => r.patient_id === anesCase.patientId),
    );
    const response = {
      // The mode and monitors as stored (none for a case the list planned): the shared reader
      // asks caseShape what the record's rules count with then, as it does on the server.
      case: { ...anesCase, ...staffingAsStored(anesCase), monitors: anesCase.monitorsAnswered === false ? null : anesCase.monitors },
      events: events.filter((e) => e.caseId === anesCase.id),
      doses: doses.filter((e) => e.caseId === anesCase.id),
      fluids: fluids.filter((e) => e.caseId === anesCase.id),
      readings: readings.filter((e) => e.caseId === anesCase.id),
      checklists: checklists.filter((e) => e.caseId === anesCase.id),
      assessments: ofCase,
    } as unknown as FactsInput['response'];
    const patientAssessments = ofPatient as unknown as AnesthesiaAssessmentRow[];
    const facts = listFacts({ response, templates, drugs, patientAssessments, weightKg: weight?.kg ?? null, nowMs: input.nowMs });
    const lastRoundShown = lastRoundShownFor(rows.missionSettings, anesCase.missionId);
    out.set(anesCase.id, {
      caseId: anesCase.id,
      caseStartedAt: text(row.started_at) ?? item.startedAt ?? null,
      lastRoundShown,
      facts: lastRoundShown ? facts : { ...facts, lastRound: null },
      // A label: it says who the person is on the mission and decides nothing.
      chartingLead: leadLabelOnMission(input.markers, anesCase.missionId, anesCase.chartingUserId),
      airway: listAirwayFact(assessmentOfCase(ofCase as unknown as AnesthesiaAssessmentRow[], patientAssessments)),
    });
  }
  return out;
}

// --- The route, for the cases this phone does not hold ---

export interface ListFactsAsk {
  /** The viewer's own cases (My cases); else one mission's list (`null` is the organization's own). */
  mine: boolean;
  missionId: string | null;
  from: string;
  to: string;
}

/**
 * What to ask the route for the cases still without facts: the days those cases are planned
 * on, of the list the screen shows. Null when there is nothing to ask (no such case, or none
 * with a day).
 */
export function listFactsAsk(scope: { mine: boolean; missionId: string | null }, missing: readonly ListedCase[]): ListFactsAsk | null {
  const days = missing.map((c) => c.plannedOn).filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  if (days.length === 0) return null;
  return { mine: scope.mine, missionId: scope.mine ? null : scope.missionId, from: days[0]!, to: days[days.length - 1]! };
}

/** The same question as text, so a screen asks again only when it changes. */
export const askKey = (ask: ListFactsAsk | null): string => (ask ? `${ask.mine ? 'mine' : (ask.missionId ?? 'org')}|${ask.from}|${ask.to}` : '');

/** The route's answer as the rows read it. An answer that is not the route's shape gives nothing. */
export function factsFromAnswer(answer: unknown): { byCase: Map<string, CaseListFacts>; readAtMs: number } | null {
  const a = answer as Partial<ListFactsResponse> | null | undefined;
  const readAtMs = a && typeof a.readAt === 'string' ? Date.parse(a.readAt) : Number.NaN;
  if (!a || !Array.isArray(a.cases) || Number.isNaN(readAtMs)) return null;
  const byCase = new Map<string, CaseListFacts>();
  for (const c of a.cases) {
    if (c && typeof c.caseId === 'string' && c.facts && typeof c.facts === 'object') byCase.set(c.caseId, c);
  }
  return { byCase, readAtMs };
}

// --- One answer for the rows ---

export interface ListLineEntry {
  entry: CaseListFacts;
  /** The moment these facts were read; every age in them counts up to it. */
  readAtMs: number;
  /** From this phone's own rows, or from the server's answer. */
  source: 'phone' | 'server';
}

/**
 * The facts each shown case draws: the phone's own for a record it holds, else the server's
 * answer while there is a connection. A case with neither has no entry, so its row is as it was.
 */
export function mergeListFacts(input: {
  listed: readonly ListedCase[];
  held: ReadonlyMap<string, CaseListFacts>;
  heldReadAtMs: number;
  answer: { byCase: ReadonlyMap<string, CaseListFacts>; readAtMs: number } | null;
  connected: boolean;
}): Map<string, ListLineEntry> {
  const out = new Map<string, ListLineEntry>();
  for (const c of input.listed) {
    const own = input.held.get(c.id);
    if (own) {
      out.set(c.id, { entry: own, readAtMs: input.heldReadAtMs, source: 'phone' });
      continue;
    }
    const answered = input.connected ? input.answer?.byCase.get(c.id) : undefined;
    if (answered && input.answer) out.set(c.id, { entry: answered, readAtMs: input.answer.readAtMs, source: 'server' });
  }
  return out;
}

// --- The time of day of the round ---

/**
 * A moment as the list writes its own times: the person's 12 or 24 hour choice, in the zone
 * their time display names (the mission's, this phone's or their home zone).
 */
export function listClock(prefs: TimePrefs, missionZone: string | null | undefined): (iso: string) => string {
  return (iso) => {
    const instant = new Date(iso);
    if (Number.isNaN(instant.getTime())) return '--:--';
    const device = deviceZone();
    const mission = missionZone && isValidTimeZone(missionZone) ? missionZone : device;
    return formatClock(instant, displayTimeZone(prefs, mission, device), prefs.timeFormat);
  };
}
