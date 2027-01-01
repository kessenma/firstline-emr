// apps/mobile/src/hooks/useLeadLabels.ts
//
// The label a mission's lead carries after the name, for any list of that mission's people.
// It reads the marker rows the phone already holds (no request to a server), so the labels are
// there without a connection. A label only: nothing that decides what a person may do reads
// this hook (utils/myCases/leadMarkers.ts says why).
import { useCallback, useMemo } from 'react';
import { usePowerSyncQuery } from './powersync';
import { MISSION_MARKERS_SQL, leadLabelOnMission, markersFromRows, markersOnMission } from '../utils/myCases/leadMarkers';

/** Gives a person's label on this mission, or null. With `enabled` false no query runs. */
export function useLeadLabels(
  missionId: string | null | undefined,
  enabled = true,
): (userId: string | null | undefined) => string | null {
  const rows = usePowerSyncQuery<Record<string, unknown>>(MISSION_MARKERS_SQL, [], { enabled }).data;
  const markers = useMemo(() => markersFromRows(rows), [rows]);
  return useCallback((userId) => leadLabelOnMission(markers, missionId, userId), [markers, missionId]);
}

/** The marker rows of one mission, as the shared label helpers take them. Labels only. */
export function useMissionMarkers(missionId: string | null | undefined, enabled = true): { userId: string; role: string }[] {
  const rows = usePowerSyncQuery<Record<string, unknown>>(MISSION_MARKERS_SQL, [], { enabled }).data;
  return useMemo(() => markersOnMission(markersFromRows(rows), missionId), [rows, missionId]);
}
