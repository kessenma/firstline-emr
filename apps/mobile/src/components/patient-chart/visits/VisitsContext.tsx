// apps/mobile/src/components/patient-chart/visits/VisitsContext.tsx
// Shares one visits view model between the Visits block and its vitals sheet, which must be
// siblings (a sheet inside another sheet doesn't open; see the chart CLAUDE.md). Visits and
// readings come from the local PowerSync tables (usePatientEncounters /
// usePatientObservations); notes come from PatientChartContext, matched by the visit's note ids.
import React, { createContext, useContext, useMemo, type ReactNode } from 'react';
import { usePatientChart } from '../PatientChartContext';
import { usePatientEncounters } from '../../../hooks/usePatientEncounters';
import { usePatientObservations } from '../../../hooks/usePatientObservations';
import { useUnitSystem } from '../../../hooks/useUnitSystem';
import type { Note } from '../../../types/notes';
import { useVisitsViewModel, type VisitsViewModel } from './useVisitsViewModel';
import { useReadingUndo, useVisitUndo } from './useVisitUndo';
import { withoutRemovedVisits } from './visitsLogic';

export type VisitsContextValue = VisitsViewModel & {
  /** The chart's notes (published and drafts) by id, for a visit's notes. */
  notesById: Record<string, Note>;
  /** Undo for visits removed on this phone (Q95). */
  visitUndo: ReturnType<typeof useVisitUndo>;
  /** Undo for single readings removed on this phone (Q108). */
  readingUndo: ReturnType<typeof useReadingUndo>;
};

const VisitsContext = createContext<VisitsContextValue | undefined>(undefined);

export function VisitsProvider({ children }: { children: ReactNode }) {
  const { patientInfo, notes, draftNotes } = usePatientChart();
  const patientId = patientInfo?.id ?? '';
  const enc = usePatientEncounters(patientId);
  const obs = usePatientObservations(patientId);
  // The viewer's units (Q74): readings show in them; the vitals form starts in them.
  const { unitSystem } = useUnitSystem();
  // Visits removed here (Q95): their readings leave the chart with them until the undo runs out.
  const visitUndo = useVisitUndo(patientId);
  const readingUndo = useReadingUndo(patientId);
  const observations = useMemo(
    () => withoutRemovedVisits(obs.observations, visitUndo.removedIds),
    [obs.observations, visitUndo.removedIds],
  );
  const refreshEnc = enc.refresh;
  const refreshObs = obs.refresh;
  const refresh = useMemo(
    () => async () => {
      await Promise.all([refreshEnc(), refreshObs()]);
    },
    [refreshEnc, refreshObs],
  );
  const vm = useVisitsViewModel({
    patientId,
    encounters: enc.encounters,
    observations,
    noteIdsByEncounter: enc.noteIdsByEncounter,
    loading: enc.loading || obs.loading,
    error: enc.error ?? obs.error,
    refresh,
    unitSystem,
  });
  const notesById = useMemo(() => {
    const out: Record<string, Note> = {};
    for (const n of [...notes, ...draftNotes]) out[n.id] = n;
    return out;
  }, [notes, draftNotes]);
  const value = useMemo(
    () => ({ ...vm, notesById, visitUndo, readingUndo }),
    [vm, notesById, visitUndo, readingUndo],
  );
  return <VisitsContext.Provider value={value}>{children}</VisitsContext.Provider>;
}

export function useVisits(): VisitsContextValue {
  const vm = useContext(VisitsContext);
  if (!vm) throw new Error('useVisits must be used within VisitsProvider');
  return vm;
}

export default VisitsContext;
