// apps/web/components/my-cases/useCaseData.ts
"use client";
//
// The data the My cases and Theatre list pages read, through React Query, and the draft
// editor a planner works in (local changes saved a moment after the last edit with PUT
// /api/my-cases/drafts; the server merges field by field and names who else is editing).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { isClinician } from "@firstline/shared/user";
import { emptyDraft, initialsOf, type CaseListItem, type CasePatientSummary, type DraftData, type DraftRow } from "@firstline/shared/my-cases";
import * as api from "./casesApi";

export interface Viewer {
  userId: string;
  name: string;
  isAdmin: boolean;
  isClinician: boolean;
}

export function useViewer(): Viewer | null {
  const { data: session } = useSession();
  return useMemo(() => {
    const u = session?.user;
    if (!u?.id) return null;
    return {
      userId: u.id,
      name: `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.email || "",
      isAdmin: !!u.isAdmin,
      isClinician: isClinician(u.accountType),
    };
  }, [session?.user]);
}

// ─── Missions ───────────────────────────────────────────────────────────────────────────────

export interface CaseMission {
  id: string;
  name: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  isActiveIntake: boolean;
}

const MISSION_KEY = "fl_case_mission";

/** The missions a list can show, and the one picked (kept in this browser). `null` = the organization. */
/** The one mission of the viewer's live cases today, when they are all on one of their missions. */
export function missionOfToday(cases: ReadonlyArray<Pick<CaseListItem, "missionId" | "cancelledAt">>, missions: ReadonlyArray<{ id: string }>): string | null {
  const ids = new Set(cases.filter((c) => !c.cancelledAt && c.missionId).map((c) => c.missionId as string));
  if (ids.size !== 1) return null;
  const [id] = [...ids];
  return missions.some((x) => x.id === id) ? id! : null;
}

export function useCaseMissions() {
  const query = useQuery({
    queryKey: ["case-missions"],
    queryFn: async (): Promise<CaseMission[]> => {
      const res = await fetch("/api/missions", { credentials: "include" });
      if (!res.ok) throw new Error("Couldn't load the missions.");
      const data = (await res.json()) as { missions?: CaseMission[] };
      return data.missions ?? [];
    },
    staleTime: 5 * 60 * 1000,
  });
  const missions = query.data ?? [];
  const [picked, setPicked] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (picked !== undefined || !query.isSuccess) return;
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(MISSION_KEY);
    } catch {
      // No storage: fall back to the default below.
    }
    if (stored && missions.some((m) => m.id === stored)) return setPicked(stored);
    const pick =
      missions.find((m) => m.status === "active" && m.isActiveIntake) ??
      missions.find((m) => m.status === "active") ??
      missions.find((m) => m.status === "planned") ??
      missions[0];
    setPicked(pick?.id ?? null);
  }, [picked, query.isSuccess, missions]);

  const choose = useCallback((id: string | null) => {
    setPicked(id);
    try {
      if (id) window.localStorage.setItem(MISSION_KEY, id);
      else window.localStorage.removeItem(MISSION_KEY);
    } catch {
      // Not kept; fine.
    }
  }, []);

  return {
    missions,
    missionId: picked ?? null,
    mission: missions.find((m) => m.id === picked) ?? null,
    ready: picked !== undefined,
    isLoading: query.isLoading,
    choose,
  };
}

// ─── Lists ──────────────────────────────────────────────────────────────────────────────────

const LIST_OPTIONS = { staleTime: 15_000, refetchOnMount: true as const, refetchOnWindowFocus: true as const, refetchInterval: 60_000 };

export function useCaseSettings(missionId: string | null, enabled = true) {
  return useQuery({
    queryKey: ["case-settings", missionId ?? "org"],
    queryFn: () => api.getSettings(missionId),
    enabled,
    staleTime: 30_000,
    refetchOnMount: true,
  });
}

/**
 * Names for patients a draft plans a case for but no loaded list knows (a patient who isn't
 * cleared has no row in Waiting): read from the shared patient list every staff member has
 * (/api/patient, active and discharged), page by page until every id is found. The list carries
 * no record number, so those rows show initials only.
 */
export function usePatientSummaries(ids: readonly string[]) {
  const wanted = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ["case-patient-names", wanted.join(",")],
    enabled: wanted.length > 0,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<Map<string, CasePatientSummary>> => {
      const out = new Map<string, CasePatientSummary>();
      let cursor: string | null = null;
      for (let page = 0; page < 10 && out.size < wanted.length; page++) {
        const qs = new URLSearchParams({ limit: "500", scope: "all" });
        if (cursor) qs.set("cursor", cursor);
        const res = await fetch(`/api/patient?${qs.toString()}`, { credentials: "include" });
        if (!res.ok) break;
        const body = (await res.json()) as {
          data?: Array<{ id: string; firstName: string | null; lastName: string | null; status: string | null }>;
          pagination?: { nextCursor?: string | null; hasMore?: boolean };
        };
        for (const p of body.data ?? []) {
          if (!wanted.includes(p.id)) continue;
          out.set(p.id, {
            id: p.id,
            firstName: p.firstName ?? "",
            lastName: p.lastName ?? "",
            initials: initialsOf(p.firstName, p.lastName),
            mrn: null,
            status: p.status ?? null,
          });
        }
        if (!body.pagination?.hasMore || !body.pagination.nextCursor) break;
        cursor = body.pagination.nextCursor;
      }
      return out;
    },
  });
}

export function useCaseList(missionId: string | null, from: string | null, to: string | null, enabled = true) {
  return useQuery({
    queryKey: ["case-list", missionId ?? "org", from, to],
    queryFn: () => api.listCases({ missionId, from: from ?? undefined, to: to ?? undefined }),
    enabled,
    ...LIST_OPTIONS,
  });
}

export function useMyCaseList(from: string | null, to: string | null) {
  return useQuery({
    queryKey: ["case-list", "mine", from, to],
    queryFn: () => api.listMyCases({ from: from ?? undefined, to: to ?? undefined }),
    ...LIST_OPTIONS,
  });
}

/** After any write: every list, setting and draft read again. */
export function useRefreshCases() {
  const qc = useQueryClient();
  return useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["case-list"] });
    void qc.invalidateQueries({ queryKey: ["case-drafts"] });
    void qc.invalidateQueries({ queryKey: ["case-settings"] });
  }, [qc]);
}

// ─── The draft editor ───────────────────────────────────────────────────────────────────────

interface LocalDraft {
  data: DraftData;
  /** The stored draft's editedAt as this page last saw it (merge). */
  seenEditedAt: string | null;
  dirty: boolean;
}

const SAVE_AFTER_MS = 800;

/**
 * Drafts of a mission's days, editable here. Edits change the page at once; each day is saved
 * a moment after its last edit. `flush` saves everything now (before Publish).
 */
export function useDraftEditor(missionId: string | null, from: string, to: string, enabled: boolean) {
  const query = useQuery({
    queryKey: ["case-drafts", missionId ?? "org", from, to],
    queryFn: () => api.listDrafts({ missionId, from, to }),
    enabled,
    ...LIST_OPTIONS,
  });
  const [local, setLocal] = useState<Record<string, LocalDraft>>({});
  const [alsoEditing, setAlsoEditing] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const localRef = useRef(local);
  localRef.current = local;

  // A different mission or range: start again from what the server has.
  const keyRef = useRef(`${missionId}|${from}|${to}`);

  // Take the server's drafts for every day that has no unsaved edit here.
  useEffect(() => {
    const rows: DraftRow[] = query.data?.drafts ?? [];
    const key = `${missionId}|${from}|${to}`;
    const keyChanged = keyRef.current !== key;
    keyRef.current = key;
    if (keyChanged) setAlsoEditing([]);
    setLocal((prev) => {
      const next: Record<string, LocalDraft> = {};
      if (!keyChanged) for (const [day, d] of Object.entries(prev)) if (d.dirty) next[day] = d;
      for (const r of rows) if (!next[r.day]) next[r.day] = { data: r.data, seenEditedAt: r.editedAt, dirty: false };
      return next;
    });
  }, [query.data, missionId, from, to]);

  const saveDay = useCallback(
    async (day: string) => {
      const d = localRef.current[day];
      if (!d || !d.dirty) return;
      setSaving(true);
      try {
        const res = await api.saveDraft({ missionId, day, data: d.data, editedOn: "web", seenEditedAt: d.seenEditedAt });
        setLocal((prev) => {
          const cur = prev[day];
          // Edited again while saving: keep the newer local copy, note what the server saw.
          if (cur && cur.data !== d.data) return { ...prev, [day]: { ...cur, seenEditedAt: res.draft.editedAt } };
          return { ...prev, [day]: { data: res.draft.data, seenEditedAt: res.draft.editedAt, dirty: false } };
        });
        setAlsoEditing(res.alsoEditing);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "The draft could not be saved.");
      } finally {
        setSaving(false);
      }
    },
    [missionId],
  );

  const edit = useCallback(
    (day: string, change: (draft: DraftData) => DraftData) => {
      setLocal((prev) => {
        const cur = prev[day]?.data ?? emptyDraft(new Date().toISOString());
        return { ...prev, [day]: { data: change(cur), seenEditedAt: prev[day]?.seenEditedAt ?? null, dirty: true } };
      });
      clearTimeout(timers.current[day]);
      timers.current[day] = setTimeout(() => void saveDay(day), SAVE_AFTER_MS);
    },
    [saveDay],
  );

  const flush = useCallback(async () => {
    for (const t of Object.values(timers.current)) clearTimeout(t);
    for (const day of Object.keys(localRef.current)) await saveDay(day);
  }, [saveDay]);

  useEffect(() => () => {
    for (const t of Object.values(timers.current)) clearTimeout(t);
  }, []);

  const drafts = useMemo(() => Object.entries(local).map(([day, d]) => ({ day, data: d.data })), [local]);
  const dirty = Object.values(local).some((d) => d.dirty);

  return { drafts, edit, flush, saving, dirty, error, alsoEditing, isLoading: query.isLoading, refetch: query.refetch };
}
