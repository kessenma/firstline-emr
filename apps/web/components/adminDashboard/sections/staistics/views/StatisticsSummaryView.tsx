// Docs: https://docs.firstline.care/admin/analytics/
// apps/web/components/adminDashboard/sections/staistics/views/StatisticsSummaryView.tsx
// The summary wired to its view model. Lives inside SpecialtyDataProvider (StatisticsView), whose
// patient specialties go into the CSV.
"use client";

import React from "react";
import { useStatisticsSummaryViewModel } from "../StatisticsSummaryViewModel";
import { StatisticsSummaryPanel } from "./StatisticsSummaryPanel";

export default function StatisticsSummaryView() {
  const vm = useStatisticsSummaryViewModel();
  return (
    <StatisticsSummaryPanel
      summary={vm.summary}
      topSpecialties={vm.topSpecialties}
      isLoading={vm.isLoading}
      error={vm.error}
      isRefreshing={vm.isRefreshing}
      onRefresh={() => vm.refresh()}
      onExport={vm.exportCsv}
    />
  );
}
