// apps/mobile/src/hooks/useLookFirst.ts
// MedGemma's "look first" flag (docs/features/medgemma/telehealth.md, request (d); Beta), the
// phone's twin of the web's components/medgemma/useLookFirst.ts: the ids of the patients MedGemma
// flagged that are still not triaged, from GET /api/medgemma/look-first. Read by triage and admins
// only, while the request is switched on; every 30 s, so a mark from a batch shows within a
// minute, and again right after a triage save (useMedGemmaRefresh).
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { medgemmaButtonState } from '@firstline/shared/medgemma';
import { useMedGemma } from './useMedGemma';
import { fetchLookFirst } from '../services/medgemma';
import { MEDGEMMA_QUERY_KEY } from './useTriageSuggestion';

export const LOOK_FIRST_KEY = ['medgemma', 'look-first'] as const;
const EMPTY: ReadonlySet<string> = new Set();

/** The flagged ids; empty for anyone but triage and admins, or while the flag is off. */
export function useLookFirst(mayTriage: boolean): ReadonlySet<string> {
  const { info } = useMedGemma();
  const on = mayTriage && medgemmaButtonState(info, 'look_first') === 'on';
  const q = useQuery({
    queryKey: LOOK_FIRST_KEY,
    queryFn: fetchLookFirst,
    enabled: on,
    staleTime: 20_000,
    refetchInterval: on ? 30_000 : false,
    retry: 1,
  });
  const ids = q.data;
  return useMemo(() => (on && ids && ids.length > 0 ? new Set(ids) : EMPTY), [on, ids]);
}

/** How long after a save the server is asked once more (the phone's write uploads meanwhile). */
const AFTER_UPLOAD_MS = 5_000;

/**
 * Read MedGemma's answers again (suggestions and look-first marks): now, and once more a few
 * seconds later, when a triage save made on this phone has reached the server.
 */
export function useMedGemmaRefresh(): () => void {
  const queryClient = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: MEDGEMMA_QUERY_KEY });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void queryClient.invalidateQueries({ queryKey: MEDGEMMA_QUERY_KEY });
    }, AFTER_UPLOAD_MS);
  }, [queryClient]);
}
