// apps/web/lib/admin/statisticsReport.ts
//
// Admin → Statistics: the top specialties and the CSV export, from the summary route
// (GET /api/admin/GET/statistics/summary) and the patient specialty spread. The same numbers the
// phone's Statistics screen shows and shares. Pure; tested next to it.

import type { SpecialtyBreakdownItem, StatisticsData } from "@firstline/shared/admin";
import { accountTabLabel } from "@/lib/admin/accountTabs";

/** The specialties with the most clinicians, none at 0, most first (the phone shows 5). */
export function topSpecialties(
  list: readonly SpecialtyBreakdownItem[],
  limit = 5,
): SpecialtyBreakdownItem[] {
  return withCounts(list).slice(0, limit);
}

function withCounts(list: readonly SpecialtyBreakdownItem[]): SpecialtyBreakdownItem[] {
  return list.filter((s) => s.count > 0).sort((a, b) => b.count - a.count);
}

function cell(value: unknown): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

/** The whole report as CSV: Section, Item, Value; one row per number. */
export function statisticsCsv(
  summary: StatisticsData,
  patientSpecialties: readonly SpecialtyBreakdownItem[],
): string {
  const { userCounts: u, activityMetrics: a } = summary;
  const generated =
    summary.lastUpdated instanceof Date ? summary.lastUpdated.toISOString() : summary.lastUpdated;
  const rows: unknown[][] = [
    ["Section", "Item", "Value"],
    ["Report", "Generated", generated],
    ["Users", "Total users", u.totalUsers],
    ["Users", "New signups", u.newSignups],
    ["Users", "Existing", u.existingUsers],
    ["Users", "Denied", u.deniedUsers],
    ["Users", "Admins", u.adminUsers],
    ["Users", accountTabLabel("clinicians"), u.doctorCount],
    ["Users", accountTabLabel("triage"), u.triageCount],
    ...withCounts(summary.specialtyBreakdown).map((s) => ["Clinician specialties", s.specialty, s.count]),
    ...withCounts(patientSpecialties).map((s) => ["Patient specialties", s.specialty, s.count]),
    ["Activity", "Medical orders", a.medicalOrdersCount],
    ["Activity", "Notifications sent", a.notificationsCount],
    ["Activity", "Signups in the last 7 days", a.lastWeekSignups],
    ["Activity", "Signups in the last 30 days", a.lastMonthSignups],
  ];
  return rows.map((r) => r.map(cell).join(",")).join("\n");
}
