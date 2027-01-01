// apps/mobile/src/hooks/useTriageSuggestion.ts
// One patient's MedGemma specialty suggestion (docs/features/medgemma/triage-specialty.md), the
// phone's twin of the web's components/medgemma/useTriageSuggestion.ts. The cards of the list ask
// together: ids asked within 30 ms go out in one GET /api/medgemma/triage-specialty. Asked only
// while the request is on and the patient's specialty can be picked; read again every two
// minutes, and at once after a pick or a sample intake (invalidate MEDGEMMA_QUERY_KEY).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { TriageSpecialtySuggestionView } from '@firstline/shared/medgemma';
import { fetchTriageSuggestions } from '../services/medgemma';

/** Every MedGemma query on the phone starts with this (suggestions, the look-first flags). */
export const MEDGEMMA_QUERY_KEY = ['medgemma'] as const;
export const triageSuggestionKey = (patientId: string) => ['medgemma', 'triage-specialty', patientId] as const;

type Waiter = { resolve: (v: TriageSpecialtySuggestionView) => void; reject: (e: unknown) => void };
let pending = new Map<string, Waiter[]>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

async function flush(): Promise<void> {
  const batch = pending;
  pending = new Map();
  flushTimer = null;
  const ids = [...batch.keys()];
  try {
    const views = await fetchTriageSuggestions(ids);
    for (const id of ids) {
      const view = views.get(id) ?? { patientId: id, state: 'none' as const };
      for (const w of batch.get(id) ?? []) w.resolve(view);
    }
  } catch (error) {
    for (const id of ids) for (const w of batch.get(id) ?? []) w.reject(error);
  }
}

function load(patientId: string): Promise<TriageSpecialtySuggestionView> {
  return new Promise((resolve, reject) => {
    const list = pending.get(patientId) ?? [];
    list.push({ resolve, reject });
    pending.set(patientId, list);
    if (!flushTimer) flushTimer = setTimeout(() => void flush(), 30);
  });
}

export function useTriageSuggestion(patientId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: triageSuggestionKey(patientId),
    queryFn: () => load(patientId),
    enabled,
    staleTime: 60_000,
    refetchInterval: enabled ? 120_000 : false,
    retry: 1,
  });
  return {
    view: enabled ? q.data : undefined,
    set: (v: TriageSpecialtySuggestionView) => queryClient.setQueryData(triageSuggestionKey(patientId), v),
  };
}
