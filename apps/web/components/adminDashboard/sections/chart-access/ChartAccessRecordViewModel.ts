// apps/web/components/adminDashboard/sections/chart-access/ChartAccessRecordViewModel.ts
"use client";

import { useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ChartAccessAction, ChartAccessRecordRow, ChartLook } from "@firstline/shared/care-team";

export interface AdminLook extends ChartLook {
  user: { id: string; name: string | null; email: string | null };
  patient: { id: string; displayName: string };
}

export interface ChartAccessPerson {
  id: string;
  name: string | null;
  email: string | null;
}

interface RecordResponse {
  rows: ChartAccessRecordRow[];
  total: number;
  page: number;
  limit: number;
  retentionDays: number;
  people?: ChartAccessPerson[];
}

export interface ChartAccessFilterState {
  userId: string;
  patientId: string;
  patient: string;
  /** yyyy-mm-dd, the admin's own day. */
  from: string;
  to: string;
  action: ChartAccessAction | "";
}

export const EMPTY_FILTERS: ChartAccessFilterState = {
  userId: "",
  patientId: "",
  patient: "",
  from: "",
  to: "",
  action: "",
};

const PAGE_SIZE = 50;

/** The query string for the record route: dates become the start / end of the local day. */
export function chartAccessQuery(filters: ChartAccessFilterState, extra: Record<string, string> = {}) {
  const params = new URLSearchParams(extra);
  if (filters.userId) params.set("userId", filters.userId);
  if (filters.patientId) params.set("patientId", filters.patientId);
  if (filters.patient.trim().length >= 2) params.set("patient", filters.patient.trim());
  if (filters.action) params.set("action", filters.action);
  if (filters.from) {
    const d = new Date(`${filters.from}T00:00:00`);
    if (Number.isFinite(d.getTime())) params.set("from", d.toISOString());
  }
  if (filters.to) {
    const d = new Date(`${filters.to}T23:59:59.999`);
    if (Number.isFinite(d.getTime())) params.set("to", d.toISOString());
  }
  return params.toString();
}

export function useChartAccessRecordViewModel() {
  const { data: session } = useSession();
  const isAdmin = !!session?.user?.isAdmin;
  const queryClient = useQueryClient();
  // `?patientId=` (the chart's History links here) starts the record filtered to that patient.
  const [filters, setFiltersState] = useState<ChartAccessFilterState>(() => {
    if (typeof window === "undefined") return EMPTY_FILTERS;
    const id = new URLSearchParams(window.location.search).get("patientId") ?? "";
    return /^[0-9a-f-]{36}$/i.test(id) ? { ...EMPTY_FILTERS, patientId: id } : EMPTY_FILTERS;
  });
  const [page, setPage] = useState(1);

  const setFilters = (next: Partial<ChartAccessFilterState>) => {
    setFiltersState((prev) => ({ ...prev, ...next }));
    setPage(1);
  };

  const query = useQuery<RecordResponse>({
    queryKey: ["adminChartAccess", filters, page],
    queryFn: async () => {
      const qs = chartAccessQuery(filters, {
        page: String(page),
        limit: String(PAGE_SIZE),
        people: "1",
      });
      const res = await fetch(`/api/admin/GET/chart-access?${qs}`, { credentials: "same-origin" });
      if (!res.ok) throw new Error("Could not load the chart access record");
      return res.json();
    },
    enabled: isAdmin,
  });

  const retention = useMutation({
    mutationFn: async (days: number) => {
      const res = await fetch("/api/admin/POST/chart-access-retention", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Could not save the setting");
      return body as { retentionDays: number; removed: number };
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["adminChartAccess"] }),
  });

  const looksQuery = useQuery<AdminLook[]>({
    queryKey: ["adminChartLooks"],
    queryFn: async () => {
      const res = await fetch("/api/admin/GET/chart-looks", { credentials: "same-origin" });
      if (!res.ok) throw new Error("Could not load the 24-hour looks");
      const body = await res.json();
      return body.looks as AdminLook[];
    },
    enabled: isAdmin,
    refetchInterval: 60_000,
  });

  const endLook = useMutation({
    mutationFn: async ({ lookId, reason }: { lookId: string; reason: string }) => {
      const res = await fetch("/api/admin/POST/end-chart-look", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lookId, reason }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Could not end the look");
      return body;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["adminChartLooks"] });
      void queryClient.invalidateQueries({ queryKey: ["adminChartAccess"] });
    },
  });

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil((query.data?.total ?? 0) / PAGE_SIZE)),
    [query.data?.total],
  );

  const exportUrl = `/api/admin/GET/chart-access?${chartAccessQuery(filters, { format: "csv" })}`;

  return {
    rows: query.data?.rows ?? [],
    total: query.data?.total ?? 0,
    people: query.data?.people ?? [],
    retentionDays: query.data?.retentionDays ?? null,
    isLoading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    filters,
    setFilters,
    clearFilters: () => {
      setFiltersState(EMPTY_FILTERS);
      setPage(1);
    },
    page,
    setPage,
    totalPages,
    exportUrl,
    setRetention: retention.mutateAsync,
    savingRetention: retention.isPending,
    retentionError: retention.error instanceof Error ? retention.error.message : null,
    looks: looksQuery.data ?? [],
    looksError: looksQuery.error instanceof Error ? looksQuery.error.message : null,
    endLook: endLook.mutateAsync,
    endingLook: endLook.isPending,
    endLookError: endLook.error instanceof Error ? endLook.error.message : null,
  };
}
