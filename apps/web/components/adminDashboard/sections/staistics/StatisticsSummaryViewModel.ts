// Docs: https://docs.firstline.care/admin/analytics/
// apps/web/components/adminDashboard/sections/staistics/StatisticsSummaryViewModel.ts
//
// Admin, Statistics: the summary above the specialty charts (counts, users by type, top 5
// specialties, activity) from GET /api/admin/GET/statistics/summary, and the CSV export of the
// whole report (lib/admin/statisticsReport.ts). The phone's Statistics screen shows the same.
"use client";

import { useCallback, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import type { StatisticsData } from "@firstline/shared/admin";
import { useToast } from "@/components/hooks/useToast";
import { useSpecialtyData } from "@/components/adminDashboard/context/SpecialtyDataContext";
import { statisticsCsv, topSpecialties } from "@/lib/admin/statisticsReport";

export function useStatisticsSummaryViewModel() {
  const { data: session } = useSession();
  const token = session?.user?.token;
  const { setToast } = useToast();
  const { patientSpecialties } = useSpecialtyData();

  const query = useQuery<StatisticsData>({
    queryKey: ["admin-statistics-summary"],
    queryFn: async () => {
      const res = await fetch("/api/admin/GET/statistics/summary", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(res.status === 401 ? "Your session has ended." : "Could not load the statistics.");
      }
      return res.json();
    },
    enabled: !!token,
  });

  const summary = query.data ?? null;
  const top = useMemo(() => topSpecialties(summary?.specialtyBreakdown ?? []), [summary]);

  const exportCsv = useCallback(() => {
    if (!summary) return;
    try {
      const blob = new Blob([statisticsCsv(summary, patientSpecialties)], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `statistics_${new Date().toISOString().slice(0, 10)}.csv`;
      link.style.visibility = "hidden";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      setToast({
        title: "Error",
        description: error instanceof Error ? error.message : "Could not export the CSV.",
        variant: "destructive",
      });
    }
  }, [summary, patientSpecialties, setToast]);

  return {
    summary,
    topSpecialties: top,
    isLoading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    refresh: () => query.refetch(),
    isRefreshing: query.isFetching,
    exportCsv,
  };
}
