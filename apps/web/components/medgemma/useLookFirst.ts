"use client";
// apps/web/components/medgemma/useLookFirst.ts
//
// The "look first" flag on the web (docs/features/medgemma/telehealth.md, request (d); Beta): the
// ids of the patients MedGemma flagged that are still not triaged, from
// GET /api/medgemma/look-first. Read by triage and admins only, while the request is switched on;
// every 30 s so a mark from a batch shows within a minute. The dashboard moves them to the top
// (lookFirstOrder) and the rows show the mark (LookFirstMark) through LookFirstContext.
import { createContext, useContext, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { medgemmaButtonState } from "@firstline/shared/medgemma";
import { useMedGemma } from "@/hooks/useMedGemma";

const ROUTE = "/api/medgemma/look-first";
export const LOOK_FIRST_KEY = ["medgemma", "look-first"] as const;
const EMPTY: ReadonlySet<string> = new Set();

/** The flagged ids; empty for anyone but triage and admins, or while the flag is off. */
export function useLookFirst(mayTriage: boolean): ReadonlySet<string> {
  const { info } = useMedGemma();
  const on = mayTriage && medgemmaButtonState(info, "look_first") === "on";
  const q = useQuery({
    queryKey: LOOK_FIRST_KEY,
    queryFn: async (): Promise<string[]> => {
      const res = await fetch(ROUTE, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return [];
      const body = (await res.json().catch(() => null)) as { patientIds?: unknown } | null;
      return Array.isArray(body?.patientIds) ? body.patientIds.filter((x): x is string => typeof x === "string") : [];
    },
    enabled: on,
    staleTime: 20_000,
    refetchInterval: on ? 30_000 : false,
  });
  const ids = q.data;
  return useMemo(() => (on && ids && ids.length > 0 ? new Set(ids) : EMPTY), [on, ids]);
}

/** The flagged ids for the rows below (the dashboard provides it). */
export const LookFirstContext = createContext<ReadonlySet<string>>(EMPTY);

export function useIsLookFirst(patientId: string | number | null | undefined): boolean {
  const ids = useContext(LookFirstContext);
  return patientId !== null && patientId !== undefined && ids.has(String(patientId));
}
