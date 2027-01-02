// apps/mobile/src/hooks/useAnesthesiaCase.ts
// Reads for the anesthesia record: one case with everything charted on it, the cases of a
// patient, and the facts the header takes from the patient's chart. Every query watches its
// table, so an entry shows the moment it is saved and a row from another phone shows when sync
// delivers it. The SQL and the mappers live in utils/anesthesia (rows.ts, unsent.ts,
// chartFacts.ts).
//
// Callers mount these only while the beta feature is on (useAnesthesiaFeature); each hook also
// takes `enabled`, so nothing here runs a query with the feature off.
import { useEffect, useMemo, useState } from 'react';
import { usePowerSyncQuery } from './powersync';
import { usePatientListItems } from './usePatientListItems';
import { currentAuthor, currentUserId } from '../services/anesthesiaCases';
import {
  PATIENT_FACTS_SQL,
  WEIGHT_READINGS_SQL,
  allergyLine,
  chartWeight,
  patientInitials,
  type ChartWeight,
} from '../utils/anesthesia/chartFacts';
import {
  ALL_CASES_SQL,
  ANES_TABLES,
  CASE_SQL,
  DRUG_ROWS_SQL,
  PATIENT_CASES_SQL,
  PATIENT_CASE_COUNT_SQL,
  STAFF_SQL,
  TEMPLATE_ROWS_SQL,
  caseFromRow,
  casesFromRows,
  checklistsFromRows,
  controlledDrugsFromRows,
  dosesFromRows,
  entriesSql,
  eventsFromRows,
  fluidsFromRows,
  handoffsFromRows,
  infusionStepsFromRows,
  readingsFromRows,
  splitChartingEvents,
  staffFromRows,
  type PhoneCase,
  type PhoneControlledDrug,
  type PhoneEvent,
  type PhoneHandoff,
  type PhoneInfusionStep,
  type PhoneStaff,
  type Row,
} from '../utils/anesthesia/rows';
import { splitAfterNotes } from '../utils/anesthesia/after';
import { resolveLists, type AnesthesiaLists } from '../utils/anesthesia/lists';
import {
  UNSENT_CASES_SQL,
  UNSENT_FOR_CASE_SQL,
  unsentFromRows,
  unsentRowIds,
  withUnsentRows,
  type UnsentChange,
} from '../utils/anesthesia/unsent';
import { HANDOFFS_TABLE, INFUSION_STEPS_TABLE, toMs, type Author, type CaseMissionChoice, type CaseRecord } from '@firstline/shared/anesthesia';
import { CASE_MISSIONS_SQL, PATIENT_LISTED_PLANS_SQL, PATIENT_PLANS_SQL, caseMissionChoice } from '../utils/anesthesia/caseMission';
import { MISSION_MEMBERS_SQL } from '../utils/missionMembership';
import {
  CASE_MISSION_SETTINGS_SQL,
  caseMissionSettings,
  caseSettingsScope,
  type CaseMissionSettings,
} from '../utils/anesthesia/caseSettings';

const EVENTS_SQL = entriesSql('events');
const DOSES_SQL = entriesSql('doses');
const FLUIDS_SQL = entriesSql('fluids');
const READINGS_SQL = entriesSql('readings');
const CHECKLISTS_SQL = entriesSql('checklists');
const CONTROLLED_SQL = entriesSql('controlledDrugs');
const INFUSION_STEPS_SQL = entriesSql('infusionSteps');
const HANDOFFS_SQL = entriesSql('handoffs');

export interface AnesthesiaCaseData {
  anesCase: PhoneCase | null;
  staff: PhoneStaff[];
  /** Steps, notes, doses, fluids, rounds and pauses: what the timeline, sums and timers read. */
  record: CaseRecord;
  /** The notes after (kind `recovery_note`). */
  afterNotes: PhoneEvent[];
  /** The controlled-drug log (plan D18). */
  controlledDrugs: PhoneControlledDrug[];
  /** Round 2: every step of the case's drips (start, change of rate, stop), struck ones included. */
  infusionSteps: PhoneInfusionStep[];
  /** Round 2: where the patient went and who took over, struck ones included. */
  handoffs: PhoneHandoff[];
  /** Events the server wrote when charting changed hands. */
  chartingEvents: PhoneEvent[];
  /** Changes of this case the server refused, kept on this phone. */
  unsent: UnsentChange[];
  /** Row id → the refused new row, for the "Not on the server" mark. */
  unsentRows: Map<string, UnsentChange>;
  /** True until the case row has been read once. */
  loading: boolean;
}

export function useAnesthesiaCase(caseId: string | null | undefined, enabled = true): AnesthesiaCaseData {
  const params = caseId ? [caseId] : [];
  const on = { enabled: enabled && !!caseId };
  const caseQuery = usePowerSyncQuery<Row>(CASE_SQL, params, on);
  const staffQuery = usePowerSyncQuery<Row>(STAFF_SQL, params, on);
  const events = usePowerSyncQuery<Row>(EVENTS_SQL, params, on);
  const doses = usePowerSyncQuery<Row>(DOSES_SQL, params, on);
  const fluids = usePowerSyncQuery<Row>(FLUIDS_SQL, params, on);
  const readings = usePowerSyncQuery<Row>(READINGS_SQL, params, on);
  const checklists = usePowerSyncQuery<Row>(CHECKLISTS_SQL, params, on);
  const controlled = usePowerSyncQuery<Row>(CONTROLLED_SQL, params, on);
  const infusionRows = usePowerSyncQuery<Row>(INFUSION_STEPS_SQL, params, on);
  const handoffRows = usePowerSyncQuery<Row>(HANDOFFS_SQL, params, on);
  const unsentQuery = usePowerSyncQuery<Row>(UNSENT_FOR_CASE_SQL, params, on);

  const unsent = useMemo(() => unsentFromRows(unsentQuery.data), [unsentQuery.data]);
  const unsentRows = useMemo(() => unsentRowIds(unsent), [unsent]);

  const anesCase = useMemo(
    () => caseFromRow(withUnsentRows(caseQuery.data, unsent, ANES_TABLES.CASES).find((r) => r.id === caseId)),
    [caseQuery.data, unsent, caseId],
  );
  const staff = useMemo(
    () => staffFromRows(withUnsentRows(staffQuery.data, unsent, ANES_TABLES.STAFF)),
    [staffQuery.data, unsent],
  );
  const split = useMemo(() => {
    const all = eventsFromRows(withUnsentRows(events.data, unsent, ANES_TABLES.EVENTS));
    const { charted, charting } = splitChartingEvents(all);
    return { ...splitAfterNotes(charted), charting };
  }, [events.data, unsent]);
  const record = useMemo<CaseRecord>(
    () => ({
      events: split.charted,
      doses: dosesFromRows(withUnsentRows(doses.data, unsent, ANES_TABLES.DOSES)),
      fluids: fluidsFromRows(withUnsentRows(fluids.data, unsent, ANES_TABLES.FLUIDS)),
      readings: readingsFromRows(withUnsentRows(readings.data, unsent, ANES_TABLES.READINGS)),
      checklists: checklistsFromRows(withUnsentRows(checklists.data, unsent, ANES_TABLES.CHECKLIST)),
    }),
    [split.charted, doses.data, fluids.data, readings.data, checklists.data, unsent],
  );
  const controlledDrugs = useMemo(
    () => controlledDrugsFromRows(withUnsentRows(controlled.data, unsent, ANES_TABLES.CONTROLLED_DRUGS)),
    [controlled.data, unsent],
  );
  const infusionSteps = useMemo(
    () => infusionStepsFromRows(withUnsentRows(infusionRows.data, unsent, INFUSION_STEPS_TABLE)),
    [infusionRows.data, unsent],
  );
  const handoffs = useMemo(
    () => handoffsFromRows(withUnsentRows(handoffRows.data, unsent, HANDOFFS_TABLE)),
    [handoffRows.data, unsent],
  );

  return {
    anesCase,
    staff,
    record,
    afterNotes: split.afterNotes,
    controlledDrugs,
    infusionSteps,
    handoffs,
    chartingEvents: split.charting,
    unsent,
    unsentRows,
    loading: on.enabled && (caseQuery.data === undefined || unsentQuery.data === undefined) && !caseQuery.error,
  };
}

/**
 * The Anesthesia settings of a case's mission, read from the row this phone holds (it syncs,
 * read only). They are read again whenever the row changes, so a setting changed in the middle
 * of a case applies from the next form that opens.
 */
export function useCaseMissionSettings(missionId: string | null | undefined, enabled = true): CaseMissionSettings {
  const query = usePowerSyncQuery<Row>(CASE_MISSION_SETTINGS_SQL, [caseSettingsScope(missionId)], { enabled });
  return useMemo(() => caseMissionSettings(query.data?.[0]), [query.data]);
}

/**
 * The start form's question about the mission of a case started from this patient's chart,
 * from the rows this phone holds (it works offline). `ready` is false until each table has
 * answered once, so the form never shows a question that the next moment takes back. A table
 * that cannot be read counts as empty: the case can always start, with no mission at worst.
 */
export function useCaseMissionChoice(patientId: string | null | undefined, enabled = true): { choice: CaseMissionChoice; ready: boolean } {
  const params = patientId ? [patientId] : [];
  const on = { enabled: enabled && !!patientId };
  const cases = usePowerSyncQuery<Row>(PATIENT_PLANS_SQL, params, on);
  const listed = usePowerSyncQuery<Row>(PATIENT_LISTED_PLANS_SQL, params, on);
  const missions = usePowerSyncQuery<Row>(CASE_MISSIONS_SQL, [], on);
  const members = usePowerSyncQuery<Row>(MISSION_MEMBERS_SQL, [], on);
  const userId = currentUserId();
  const choice = useMemo(
    () => caseMissionChoice({ cases: cases.data, listed: listed.data, missions: missions.data, members: members.data, userId }),
    [cases.data, listed.data, missions.data, members.data, userId],
  );
  const answered = (q: { data?: unknown; error?: unknown }) => q.data !== undefined || !!q.error;
  return { choice, ready: on.enabled && answered(cases) && answered(listed) && answered(missions) && answered(members) };
}

/** A case on a list, and whether the server refused it (it is then on this phone only). */
export interface ListedCase {
  anesCase: PhoneCase;
  unsent: UnsentChange | null;
}

function newestFirst(cases: ListedCase[]): ListedCase[] {
  return cases
    .map((c, i) => ({ c, i, ms: toMs(c.anesCase.createdAt) ?? 0 }))
    .sort((a, b) => b.ms - a.ms || a.i - b.i)
    .map((x) => x.c);
}

/** The cases of one patient (or every case when `patientId` is null), newest first. */
export function useAnesthesiaCases(patientId: string | null | undefined, enabled = true): { cases: ListedCase[]; loading: boolean } {
  const query = usePowerSyncQuery<Row>(patientId ? PATIENT_CASES_SQL : ALL_CASES_SQL, patientId ? [patientId] : [], { enabled });
  const unsentQuery = usePowerSyncQuery<Row>(UNSENT_CASES_SQL, [], { enabled });
  const cases = useMemo(() => {
    const unsent = unsentFromRows(unsentQuery.data).filter((u) => !patientId || u.patientId === patientId);
    const held = unsentRowIds(unsent);
    return newestFirst(
      casesFromRows(withUnsentRows(query.data, unsent, ANES_TABLES.CASES)).map((anesCase) => ({
        anesCase,
        unsent: held.get(anesCase.id) ?? null,
      })),
    );
  }, [query.data, unsentQuery.data, patientId]);
  return { cases, loading: enabled && query.data === undefined && !query.error };
}

/** How many cases the phone holds for one patient. Runs only while `enabled`. */
export function usePatientCaseCount(patientId: string | null | undefined, enabled: boolean): number {
  const query = usePowerSyncQuery<{ n: number }>(PATIENT_CASE_COUNT_SQL, patientId ? [patientId] : [], {
    enabled: enabled && !!patientId,
  });
  return Number(query.data?.[0]?.n ?? 0) || 0;
}

/** The organization's templates and drug list, or the built-in ones while it has none. */
export function useAnesthesiaLists(enabled = true): AnesthesiaLists {
  const templates = usePowerSyncQuery<Row>(TEMPLATE_ROWS_SQL, [], { enabled });
  const drugs = usePowerSyncQuery<Row>(DRUG_ROWS_SQL, [], { enabled });
  return useMemo(() => resolveLists(templates.data, drugs.data), [templates.data, drugs.data]);
}

/** Who is signed in on this phone, and this phone's id. Null until both are read. */
export function useCurrentAuthor(): Author | null {
  const [author, setAuthor] = useState<Author | null>(null);
  useEffect(() => {
    let cancelled = false;
    currentAuthor()
      .then((a) => {
        if (!cancelled) setAuthor(a);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return author;
}

export interface ChartFacts {
  initials: string;
  weight: ChartWeight | null;
  allergies: string;
}

/** Initials, weight and allergies, read from the patient's chart each time (never copied). */
export function useChartFacts(patientId: string | null | undefined): ChartFacts {
  const params = patientId ? [patientId] : [];
  const enabled = { enabled: !!patientId };
  const patient = usePowerSyncQuery<Row>(PATIENT_FACTS_SQL, params, enabled);
  const weights = usePowerSyncQuery<Row>(WEIGHT_READINGS_SQL, params, enabled);
  const lists = usePatientListItems(patientId);

  return useMemo(() => {
    const row = patient.data?.[0] ?? null;
    return {
      initials: patientInitials(row?.first_name, row?.last_name),
      weight: chartWeight(row, weights.data),
      allergies: allergyLine(lists.items),
    };
  }, [patient.data, weights.data, lists.items]);
}

export interface StaffDirectoryEntry {
  userId: string;
  name: string;
  accountType: string;
}

const STAFF_DIRECTORY_SQL =
  "SELECT id, first_name, last_name, account_type FROM users WHERE authorized = 1 ORDER BY last_name, first_name";

/** The staff directory on this phone (the synced users table), for picking who is on a case. */
export function useStaffDirectory(enabled = true): StaffDirectoryEntry[] {
  const query = usePowerSyncQuery<Row>(STAFF_DIRECTORY_SQL, [], { enabled });
  return useMemo(() => {
    const out: StaffDirectoryEntry[] = [];
    for (const row of query.data ?? []) {
      const name = `${typeof row.first_name === 'string' ? row.first_name : ''} ${typeof row.last_name === 'string' ? row.last_name : ''}`.trim();
      if (typeof row.id === 'string' && name) {
        out.push({ userId: row.id, name, accountType: typeof row.account_type === 'string' ? row.account_type : '' });
      }
    }
    return out;
  }, [query.data]);
}
