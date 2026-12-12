// apps/mobile/src/viewModels/admin/useSetupChecklistViewModel.ts
// Data for the admin "Getting your server ready" checklist.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import type { ChecklistAction, SetupChecklist } from '@firstline/shared/admin';
import { SetupChecklistError, setupChecklistApi } from '../../services/SetupChecklistService';

const errorText = (e: unknown) =>
  e instanceof SetupChecklistError && e.message ? e.message : 'Something went wrong. Try again.';

export function useSetupChecklistViewModel() {
  const [data, setData] = useState<SetupChecklist | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  const refetch = useCallback(async () => {
    setIsFetching(true);
    try {
      setData(await setupChecklistApi.get());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setIsFetching(false);
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refetch();
    // Steps tick themselves: check again when the admin comes back to the app
    // (React Query's focus refetch isn't wired in this app).
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') void refetch();
    });
    return () => sub.remove();
  }, [refetch]);

  const act = useCallback(async (action: ChecklistAction) => {
    setIsSaving(true);
    try {
      setData(await setupChecklistApi.act(action));
      setError(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setIsSaving(false);
    }
  }, []);

  const todo = useMemo(() => data?.steps.filter(s => !s.done) ?? [], [data]);
  const done = useMemo(() => data?.steps.filter(s => s.done) ?? [], [data]);

  return { data, isLoading, isFetching, isSaving, error, refetch, act, todo, done, showDone, setShowDone };
}

export type SetupChecklistViewModel = ReturnType<typeof useSetupChecklistViewModel>;
