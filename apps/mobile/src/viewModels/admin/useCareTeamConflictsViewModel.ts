// apps/mobile/src/viewModels/admin/useCareTeamConflictsViewModel.ts
//
// Care team conflicts (admin parity M6a). The admin section lists every open conflict; the
// patient chart's banner offers Resolve on its own one. Both read the phone's synced tables
// (utils/admin/careTeamConflicts.ts) and settle a conflict through the same route.
//
// After the server takes a resolve the conflict is hidden at once; the synced row turns
// "resolved" with the next sync and leaves the list for good (the web's list too).

import { useCallback, useMemo, useState } from 'react';
import type { CareTeamConflict } from '@firstline/shared/patient';
import type { CareTeamConflictItem } from '@firstline/shared/admin';
import { usePowerSyncQuery } from '../../hooks/powersync';
import { useCareTeamConflicts } from '../../hooks/useCareTeamConflicts';
import {
  CONFLICT_PATIENTS_SQL,
  CONFLICT_USERS_SQL,
  conflictIds,
  conflictItems,
  resolveCareTeamConflict,
  resolveConflictBody,
  type ConflictPatientRow,
  type ConflictUserRow,
} from '../../utils/admin/careTeamConflicts';

/** The conflicts as list items, with the names this phone holds. */
export function useConflictItems(conflicts: readonly CareTeamConflict[]): CareTeamConflictItem[] {
  const { patientIds, userIds } = useMemo(() => conflictIds(conflicts), [conflicts]);
  const patients = usePowerSyncQuery<ConflictPatientRow>(CONFLICT_PATIENTS_SQL, [JSON.stringify(patientIds)], {
    enabled: patientIds.length > 0,
  });
  const users = usePowerSyncQuery<ConflictUserRow>(CONFLICT_USERS_SQL, [JSON.stringify(userIds)], {
    enabled: userIds.length > 0,
  });
  return useMemo(
    () => conflictItems(conflicts, patients.data ?? [], users.data ?? []),
    [conflicts, patients.data, users.data],
  );
}

export interface ResolveConflictState {
  /** The conflict being sent, so only its sheet waits. */
  resolvingId: string | null;
  /** Why the last resolve failed (the server's words, or no connection). */
  error: string | null;
  clearError: () => void;
  /** True when the server took it. */
  resolve: (conflictId: string, winnerUserId: string, notes: string) => Promise<boolean>;
}

export function useResolveConflict(onResolved?: (conflictId: string) => void): ResolveConflictState {
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resolve = useCallback(
    async (conflictId: string, winnerUserId: string, notes: string) => {
      if (resolvingId) return false;
      setResolvingId(conflictId);
      setError(null);
      const result = await resolveCareTeamConflict(resolveConflictBody(conflictId, winnerUserId, notes));
      setResolvingId(null);
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      onResolved?.(conflictId);
      return true;
    },
    [resolvingId, onResolved],
  );

  return { resolvingId, error, clearError: useCallback(() => setError(null), []), resolve };
}

export interface CareTeamConflictsViewModel extends ResolveConflictState {
  items: CareTeamConflictItem[];
  loading: boolean;
  loadError: string | null;
}

export function useCareTeamConflictsViewModel(): CareTeamConflictsViewModel {
  const { conflicts, loading, error } = useCareTeamConflicts();
  const [hidden, setHidden] = useState<string[]>([]);
  const all = useConflictItems(conflicts);
  const items = useMemo(() => all.filter(i => !hidden.includes(i.id)), [all, hidden]);
  const onResolved = useCallback((id: string) => setHidden(h => [...h, id]), []);
  const resolveState = useResolveConflict(onResolved);
  return {
    ...resolveState,
    items,
    loading: loading && conflicts.length === 0,
    loadError: error ? "Couldn't read the conflicts on this phone." : null,
  };
}
