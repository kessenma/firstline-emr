// apps/mobile/src/hooks/useAnesthesiaListFacts.ts
// The reads behind the anesthesia line of the Theatre list and My cases. The rules and the
// words are in utils/anesthesia/listFacts.ts; this file only runs the reads.
//
// - Beta feature off: no query, no request, no line.
// - First it asks which of the shown patients' charts this phone holds (the question a chart
//   screen asks). Only the records of those charts are read from the phone's tables, so no
//   query is made against a chart the phone does not hold.
// - The other running and recovering cases are asked of the server, only with a connection and
//   only once the first answer is in. A failure says nothing: those rows stay as they were.
import { useEffect, useMemo, useState } from 'react';
import type { ListFactsResponse } from '@firstline/shared/anesthesia';
import { usePowerSyncQuery } from './powersync';
import { useSyncConnection } from './powersync/useSyncStatus';
import { useAnesthesiaFeature } from './useAnesthesiaFeature';
import { getListFacts } from '../services/anesthesiaListFacts';
import type { TimePrefs } from '../utils/myCases/dayTimes';
import { MISSION_MARKERS_SQL, markersFromRows } from '../utils/myCases/leadMarkers';
import {
  MISSION_SETTINGS_SQL,
  askKey,
  assessmentsOfPatientsSql,
  casesSql,
  casesWithLine,
  entriesOfCasesSql,
  factsFromAnswer,
  heldChartsSql,
  heldListFacts,
  inValues,
  listClock,
  listFactsAsk,
  mergeListFacts,
  typedWeightsSql,
  weightReadingsSql,
  type ListLineEntry,
  type ListedCase,
} from '../utils/anesthesia/listFacts';
import { DRUG_ROWS_SQL, ENTRY_TABLE_NAMES, TEMPLATE_ROWS_SQL, text, type Row } from '../utils/anesthesia/rows';

/** How often the ages are read again while a line shows (the web's list reads at this pace). */
export const LIST_FACTS_PACE_MS = 60_000;

export interface ListFactsOnPhone {
  /** The facts of each shown case that has any; a case without is not here. */
  byCase: ReadonlyMap<string, ListLineEntry>;
  /** A moment as a time of day, as the list writes its own times. */
  clock: (iso: string) => string;
}

export interface ListFactsQuery {
  /** The cases the screen shows as rows. */
  shown: readonly ListedCase[];
  /** My cases (the person's own cases); else one mission's Theatre list. */
  mine: boolean;
  missionId: string | null;
  missionZone?: string | null;
  prefs: TimePrefs;
}

const unique = (values: readonly string[]) => [...new Set(values)];

export function useAnesthesiaListFacts(q: ListFactsQuery): ListFactsOnPhone {
  const { enabled } = useAnesthesiaFeature();
  const { isConnected } = useSyncConnection();

  // The screens hand over a new list on every render: the reads follow what is in it.
  const wantedKey = enabled
    ? casesWithLine(q.shown)
        .map((c) => [c.id, c.patientId, c.missionId ?? '', c.status ?? '', c.plannedOn ?? '', c.startedAt ?? ''].join('|'))
        .join(',')
    : '';
  const wanted = useMemo<ListedCase[]>(
    () =>
      wantedKey === ''
        ? []
        : wantedKey.split(',').map((line) => {
            const [id, patientId, missionId, status, plannedOn, startedAt] = line.split('|');
            return { id: id!, patientId: patientId!, missionId: missionId || null, status: status || null, plannedOn: plannedOn || null, startedAt: startedAt || null };
          }),
    [wantedKey],
  );
  const on = wanted.length > 0;

  // Which of these charts the phone holds.
  const patientIds = useMemo(() => unique(wanted.map((c) => c.patientId)), [wanted]);
  const charts = usePowerSyncQuery<Row>(heldChartsSql(patientIds.length), inValues(patientIds), { enabled: on });
  const chartsKnown = on && (charts.data !== undefined || !!charts.error);
  const heldPatients = useMemo(() => new Set((charts.data ?? []).map((r) => text(r.id)).filter((id): id is string => !!id)), [charts.data]);
  const heldCases = useMemo(() => wanted.filter((c) => heldPatients.has(c.patientId)), [wanted, heldPatients]);
  const caseIds = useMemo(() => heldCases.map((c) => c.id), [heldCases]);
  const heldPatientIds = useMemo(() => unique(heldCases.map((c) => c.patientId)), [heldCases]);
  const onHeld = caseIds.length > 0;

  // The records of the held charts, from the phone's own tables.
  const byCase = { enabled: onHeld };
  const cases = usePowerSyncQuery<Row>(casesSql(caseIds.length), inValues(caseIds), byCase);
  const events = usePowerSyncQuery<Row>(entriesOfCasesSql(ENTRY_TABLE_NAMES.events, caseIds.length), inValues(caseIds), byCase);
  const doses = usePowerSyncQuery<Row>(entriesOfCasesSql(ENTRY_TABLE_NAMES.doses, caseIds.length), inValues(caseIds), byCase);
  const fluids = usePowerSyncQuery<Row>(entriesOfCasesSql(ENTRY_TABLE_NAMES.fluids, caseIds.length), inValues(caseIds), byCase);
  const readings = usePowerSyncQuery<Row>(entriesOfCasesSql(ENTRY_TABLE_NAMES.readings, caseIds.length), inValues(caseIds), byCase);
  const checklists = usePowerSyncQuery<Row>(entriesOfCasesSql(ENTRY_TABLE_NAMES.checklists, caseIds.length), inValues(caseIds), byCase);
  const assessments = usePowerSyncQuery<Row>(assessmentsOfPatientsSql(heldPatientIds.length), inValues(heldPatientIds), byCase);
  const typedWeights = usePowerSyncQuery<Row>(typedWeightsSql(heldPatientIds.length), inValues(heldPatientIds), byCase);
  const weightReadings = usePowerSyncQuery<Row>(weightReadingsSql(heldPatientIds.length), inValues(heldPatientIds), byCase);
  const templates = usePowerSyncQuery<Row>(TEMPLATE_ROWS_SQL, [], byCase);
  const drugs = usePowerSyncQuery<Row>(DRUG_ROWS_SQL, [], byCase);
  const missionSettings = usePowerSyncQuery<Row>(MISSION_SETTINGS_SQL, [], byCase);
  const markerRows = usePowerSyncQuery<Row>(MISSION_MARKERS_SQL, [], byCase);

  // The moment the phone's own facts are read at; it moves on while a line shows.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), LIST_FACTS_PACE_MS);
    return () => clearInterval(timer);
  }, [on]);

  const held = useMemo(
    () =>
      onHeld
        ? heldListFacts({
            listed: heldCases,
            rows: {
              cases: cases.data,
              events: events.data,
              doses: doses.data,
              fluids: fluids.data,
              readings: readings.data,
              checklists: checklists.data,
              assessments: assessments.data,
              typedWeights: typedWeights.data,
              weightReadings: weightReadings.data,
              templates: templates.data,
              drugs: drugs.data,
              missionSettings: missionSettings.data,
            },
            markers: markersFromRows(markerRows.data),
            nowMs,
          })
        : new Map(),
    [onHeld, heldCases, cases.data, events.data, doses.data, fluids.data, readings.data, checklists.data, assessments.data, typedWeights.data, weightReadings.data, templates.data, drugs.data, missionSettings.data, markerRows.data, nowMs],
  );

  // The cases still without facts are asked of the server: only with a connection, and only
  // once the phone knows which charts it holds (and has read the records of those it does).
  const heldRead = !onHeld || cases.data !== undefined || !!cases.error;
  const ask = useMemo(
    () => (chartsKnown && heldRead && isConnected ? listFactsAsk({ mine: q.mine, missionId: q.missionId }, wanted.filter((c) => !held.has(c.id))) : null),
    [chartsKnown, heldRead, isConnected, q.mine, q.missionId, wanted, held],
  );
  const key = askKey(ask);
  const [answer, setAnswer] = useState<{ key: string; data: ListFactsResponse | null }>({ key: '', data: null });
  useEffect(() => {
    if (!ask || key === '') return;
    let live = true;
    const read = () => {
      void getListFacts(ask).then((data) => {
        if (live) setAnswer({ key, data });
      });
    };
    read();
    const timer = setInterval(read, LIST_FACTS_PACE_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
    // `ask` is rebuilt whenever a row arrives; the request follows the question as text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const merged = useMemo(
    () =>
      mergeListFacts({
        listed: wanted,
        held,
        heldReadAtMs: nowMs,
        // An answer to an earlier question (another mission, other days) is not this list's.
        answer: key !== '' && answer.key === key ? factsFromAnswer(answer.data) : null,
        connected: isConnected,
      }),
    [wanted, held, nowMs, key, answer, isConnected],
  );
  const clock = useMemo(() => listClock(q.prefs, q.missionZone), [q.prefs, q.missionZone]);
  return useMemo(() => ({ byCase: merged, clock }), [merged, clock]);
}
