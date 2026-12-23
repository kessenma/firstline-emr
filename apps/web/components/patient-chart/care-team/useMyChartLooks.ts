// apps/web/components/patient-chart/care-team/useMyChartLooks.ts
//
// The signed-in doctor's running 24-hour looks (GET /api/patient/chart-looks), so the
// dashboard opens those charts without the join prompt. Only doctors are ever refused a
// chart, so nobody else asks.
"use client";

import { useQuery } from "@tanstack/react-query";
import { isLookActive, type ChartLook } from "@firstline/shared/care-team";

export function useMyChartLooks(enabled: boolean) {
  const query = useQuery<ChartLook[]>({
    queryKey: ["myChartLooks"],
    queryFn: async () => {
      const res = await fetch("/api/patient/chart-looks", { credentials: "same-origin" });
      if (!res.ok) return [];
      const body = await res.json().catch(() => null);
      return Array.isArray(body?.looks) ? (body.looks as ChartLook[]) : [];
    },
    enabled,
    staleTime: 60_000,
  });
  const looks = query.data ?? [];
  return {
    looks,
    hasLook: (patientId: string) => looks.some((l) => l.patientId === patientId && isLookActive(l)),
    refresh: query.refetch,
  };
}
