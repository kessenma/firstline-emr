// apps/web/components/anesthesia-list/useCaseFacts.ts
"use client";
//
// The theatre list's facts about running and recovering cases, read from
// GET /api/anesthesia/list-facts for the list a page shows (the same query as its case list).
//
// It is asked as often as the case list itself and no faster (the list's own options, in
// components/my-cases/useCaseData.ts). A refusal or a failure shows nothing: the rows stay as
// they are.

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { CaseListFacts, ListFactsResponse } from "@firstline/shared/anesthesia";
// The page's own time display (My cases' code, read here and not changed).
import { displayZone, formatClock, isZone, type TimePrefs } from "@/components/my-cases/dayTimes";
import { useTimePrefs } from "@/components/my-cases/useTimePrefs";

/** The case list's own pace (LIST_OPTIONS in components/my-cases/useCaseData.ts). */
const LIST_PACE = { staleTime: 15_000, refetchOnMount: true as const, refetchOnWindowFocus: true as const, refetchInterval: 60_000 };

export interface CaseFactsQuery {
  /** A mission's list (`null` is the organization's own), or the viewer's own cases with `mine`. */
  missionId: string | null;
  from: string;
  to: string;
  mine?: boolean;
  /** The mission's time zone (its Cases settings), for a time of day shown as the page shows its own. */
  missionZone?: string | null;
}

export interface CaseFacts {
  /** A case's facts by case id: only cases whose record the viewer may open are here. */
  byCase: ReadonlyMap<string, CaseListFacts>;
  /** The moment the facts were read; every age in them counts up to it. */
  readAtMs: number;
  /** A moment as a time of day, in the viewer's time display. Unset: this device's 24-hour clock. */
  clock?: (iso: string) => string;
}

/**
 * A moment as the page writes its own times: the viewer's 12 or 24 hour choice, in the zone their
 * time display names (the mission's, this device's or their home zone).
 */
export function listClock(prefs: TimePrefs, missionZone: string | null | undefined): (iso: string) => string {
  return (iso) => {
    const instant = new Date(iso);
    if (Number.isNaN(instant.getTime())) return "--:--";
    return formatClock(instant, displayZone(prefs, isZone(missionZone) ? missionZone : null), prefs.timeFormat);
  };
}

const NONE: CaseFacts = { byCase: new Map(), readAtMs: 0 };

export function listFactsUrl(q: CaseFactsQuery): string {
  const params = new URLSearchParams({ from: q.from, to: q.to });
  if (q.mine) params.set("mine", "1");
  else params.set("missionId", q.missionId ?? "org");
  return `/api/anesthesia/list-facts?${params.toString()}`;
}

/** The answer as the rows read it. An answer that is not the route's shape gives nothing. */
export function caseFactsOf(answer: ListFactsResponse | null | undefined): CaseFacts {
  const readAtMs = answer ? Date.parse(answer.readAt) : Number.NaN;
  if (!answer || !Array.isArray(answer.cases) || Number.isNaN(readAtMs)) return NONE;
  return { byCase: new Map(answer.cases.map((c) => [c.caseId, c])), readAtMs };
}

export function useCaseFacts(q: CaseFactsQuery, enabled = true): CaseFacts {
  const query = useQuery({
    queryKey: ["anesthesia-list-facts", q.mine ? "mine" : (q.missionId ?? "org"), q.from, q.to],
    queryFn: async (): Promise<ListFactsResponse | null> => {
      const res = await fetch(listFactsUrl(q), { credentials: "include" });
      return res.ok ? ((await res.json()) as ListFactsResponse) : null;
    },
    enabled: enabled && !!q.from && !!q.to,
    retry: false,
    ...LIST_PACE,
  });
  const { prefs } = useTimePrefs();
  return useMemo(() => ({ ...caseFactsOf(query.data), clock: listClock(prefs, q.missionZone) }), [query.data, prefs, q.missionZone]);
}
