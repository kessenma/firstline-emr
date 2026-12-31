"use client";
// apps/web/components/medgemma/useTriageSuggestion.ts
//
// One patient's MedGemma specialty suggestion for the Specialty cell. The rows of a dashboard
// page ask together: ids asked within 30 ms go out in one GET /api/medgemma/triage-specialty.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { TriageSpecialtySuggestionView } from "@firstline/shared/medgemma";

const ROUTE = "/api/medgemma/triage-specialty";

type Waiter = { resolve: (v: TriageSpecialtySuggestionView) => void; reject: (e: unknown) => void };
let pending = new Map<string, Waiter[]>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

async function flush(): Promise<void> {
  const batch = pending;
  pending = new Map();
  flushTimer = null;
  const ids = [...batch.keys()];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    try {
      const res = await fetch(`${ROUTE}?patientIds=${chunk.join(",")}`, { credentials: "same-origin", cache: "no-store" });
      const body = res.ok ? ((await res.json()) as { suggestions?: TriageSpecialtySuggestionView[] }) : { suggestions: [] };
      const byId = new Map((body.suggestions ?? []).map((s) => [s.patientId, s]));
      for (const id of chunk) {
        const v = byId.get(id) ?? { patientId: id, state: "none" as const };
        for (const w of batch.get(id) ?? []) w.resolve(v);
      }
    } catch (error) {
      for (const id of chunk) for (const w of batch.get(id) ?? []) w.reject(error);
    }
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

export const triageSuggestionKey = (patientId: string) => ["medgemma", "triage-specialty", patientId] as const;

export function useTriageSuggestion(patientId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: triageSuggestionKey(patientId),
    queryFn: () => load(patientId),
    enabled,
    staleTime: 60_000,
    refetchInterval: enabled ? 120_000 : false,
  });
  return {
    view: q.data,
    set: (v: TriageSpecialtySuggestionView) => queryClient.setQueryData(triageSuggestionKey(patientId), v),
    refresh: () => queryClient.invalidateQueries({ queryKey: triageSuggestionKey(patientId) }),
  };
}

/** Suggest now: one patient at once. Answers the new view, or throws with the server's words. */
export async function suggestNow(patientId: string): Promise<TriageSpecialtySuggestionView> {
  const res = await fetch(ROUTE, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ patientId }),
  });
  const body = (await res.json().catch(() => ({}))) as { suggestion?: TriageSpecialtySuggestionView; error?: string };
  if (!res.ok && !body.suggestion) throw new Error(body.error ?? "MedGemma did not answer");
  return body.suggestion ?? { patientId, state: "none" };
}
