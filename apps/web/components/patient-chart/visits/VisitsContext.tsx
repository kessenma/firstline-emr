// apps/web/components/patient-chart/visits/VisitsContext.tsx
"use client";
// The patient's visits and their vitals and lab results, loaded once per chart and shared by
// the Visits section, the latest-vitals card, the notes' visit picker, the call history and the
// PDF export. Writes go through /api/patient/{id}/encounters and /observations; after each
// write both lists are read again (counts, the day's visit and removals come from the server).
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  CreateObservationsResponse,
  EncounterInput,
  EncounterRow,
  EncounterSummary,
  ObservationInput,
  ObservationRow,
  RestoreEncounterResponse,
  UpdateEncounterRequest,
  UpdateObservationRequest,
} from "@firstline/shared/visits";
import * as api from "./visitsApi";
import { localDateOf, utcOffsetMinutesAt } from "./visitsHelpers";

export interface VisitsValue {
  patientId: string;
  /** Visits that aren't removed, newest first. */
  encounters: EncounterSummary[];
  /** Vitals and lab results that aren't removed, newest first. */
  observations: ObservationRow[];
  loading: boolean;
  loadError: string | null;
  refresh: () => Promise<void>;
  createEncounter: (input: EncounterInput) => Promise<EncounterRow>;
  updateEncounter: (id: string, patch: UpdateEncounterRequest) => Promise<EncounterRow>;
  /** Marks the visit entered_in_error; the server removes its vitals and labs with it. */
  removeEncounter: (id: string) => Promise<EncounterRow>;
  /** Undoes a removal within the window (Q95): the visit and the rows removed with it. */
  restoreEncounter: (id: string) => Promise<RestoreEncounterResponse>;
  /**
   * Saves measurements. Items without `encounterId` go into the day's visit (Q73): the request
   * carries this device's local date and UTC offset.
   */
  createObservations: (items: ObservationInput[], at?: Date) => Promise<CreateObservationsResponse>;
  updateObservation: (id: string, patch: UpdateObservationRequest) => Promise<ObservationRow>;
  removeObservation: (id: string) => Promise<ObservationRow>;
  /** Undoes the removal of one reading within the window (Q108). */
  restoreObservation: (id: string) => Promise<ObservationRow>;
  /** The visit another part of the chart asked to show (a call's or a note's visit). */
  focus: { visitId: string; seq: number } | null;
  focusVisit: (visitId: string) => void;
}

const VisitsContext = createContext<VisitsValue | null>(null);

export function VisitsProvider({ patientId, children }: { patientId: string; children: ReactNode }) {
  const [encounters, setEncounters] = useState<EncounterSummary[]>([]);
  const [observations, setObservations] = useState<ObservationRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ visitId: string; seq: number } | null>(null);

  const refresh = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [enc, obs] = await Promise.all([
        api.fetchEncounters(patientId),
        api.fetchObservations(patientId),
      ]);
      setEncounters(enc.filter((e) => e.status !== "entered_in_error"));
      setObservations(obs.filter((o) => o.status !== "entered_in_error"));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Couldn't load the visits");
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const afterWrite = useCallback(async <T,>(p: Promise<T>): Promise<T> => {
    const out = await p;
    await refresh();
    return out;
  }, [refresh]);

  const createEncounter = useCallback(
    (input: EncounterInput) => afterWrite(api.createEncounter(patientId, input)),
    [afterWrite, patientId],
  );
  const updateEncounter = useCallback(
    (id: string, patch: UpdateEncounterRequest) => afterWrite(api.updateEncounter(patientId, id, patch)),
    [afterWrite, patientId],
  );
  const removeEncounter = useCallback(
    (id: string) => afterWrite(api.updateEncounter(patientId, id, { status: "entered_in_error" })),
    [afterWrite, patientId],
  );
  const restoreEncounter = useCallback(
    (id: string) => afterWrite(api.restoreEncounter(patientId, id)),
    [afterWrite, patientId],
  );
  const createObservations = useCallback(
    (items: ObservationInput[], at: Date = new Date()) =>
      afterWrite(
        api.createObservations(patientId, {
          items,
          localDate: localDateOf(at),
          utcOffsetMinutes: utcOffsetMinutesAt(at),
        }),
      ),
    [afterWrite, patientId],
  );
  const updateObservation = useCallback(
    (id: string, patch: UpdateObservationRequest) => afterWrite(api.updateObservation(patientId, id, patch)),
    [afterWrite, patientId],
  );
  const removeObservation = useCallback(
    (id: string) => afterWrite(api.removeObservation(patientId, id)),
    [afterWrite, patientId],
  );
  const restoreObservation = useCallback(
    (id: string) => afterWrite(api.restoreObservation(patientId, id)),
    [afterWrite, patientId],
  );
  const focusVisit = useCallback((visitId: string) => {
    setFocus((prev) => ({ visitId, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const value = useMemo<VisitsValue>(
    () => ({
      patientId,
      encounters,
      observations,
      loading,
      loadError,
      refresh,
      createEncounter,
      updateEncounter,
      removeEncounter,
      restoreEncounter,
      createObservations,
      updateObservation,
      removeObservation,
      restoreObservation,
      focus,
      focusVisit,
    }),
    [
      patientId,
      encounters,
      observations,
      loading,
      loadError,
      refresh,
      createEncounter,
      updateEncounter,
      removeEncounter,
      restoreEncounter,
      createObservations,
      updateObservation,
      removeObservation,
      restoreObservation,
      focus,
      focusVisit,
    ],
  );

  return <VisitsContext.Provider value={value}>{children}</VisitsContext.Provider>;
}

export function useVisits(): VisitsValue {
  const ctx = useContext(VisitsContext);
  if (!ctx) throw new Error("useVisits must be used within VisitsProvider");
  return ctx;
}

/** For components that also render outside a chart (note forms, call history elsewhere). */
export function useOptionalVisits(): VisitsValue | null {
  return useContext(VisitsContext);
}
