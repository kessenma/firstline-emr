// apps/web/components/adminDashboard/sections/staistics/views/StatisticsSummaryPanel.test.ts
//
// The Statistics summary shows what the phone's Statistics screen shows: summary cards, the user
// distribution (with new signups), users by type, the top 5 clinician specialties and the
// activity numbers, plus Export CSV.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { StatisticsData } from "@firstline/shared/admin";
import { StatisticsSummaryPanel, type StatisticsSummaryPanelProps } from "./StatisticsSummaryPanel";

const SUMMARY: StatisticsData = {
  userCounts: {
    totalUsers: 81,
    newSignups: 42,
    existingUsers: 81,
    deniedUsers: 23,
    adminUsers: 7,
    doctorCount: 55,
    triageCount: 26,
  },
  specialtyBreakdown: [],
  activityMetrics: { medicalOrdersCount: 311, notificationsCount: 417, lastWeekSignups: 13, lastMonthSignups: 36 },
  lastUpdated: "2026-12-29T12:00:00.000Z",
};

function render(props: Partial<StatisticsSummaryPanelProps>): string {
  return renderToStaticMarkup(
    React.createElement(StatisticsSummaryPanel, {
      summary: SUMMARY,
      topSpecialties: [],
      isLoading: false,
      error: null,
      onExport: () => {},
      ...props,
    }),
  );
}

/** The text of one block (by data-testid), tags removed. */
function block(html: string, testId: string): string {
  const start = html.indexOf(`data-testid="${testId}"`);
  expect(start).toBeGreaterThan(-1);
  return html.slice(start, start + 4000).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

describe("statistics summary panel", () => {
  test("summary cards: total, existing, denied, admins", () => {
    const html = render({});
    expect(html.split('data-testid="statistics-card"').length - 1).toBe(4);
    const text = html.replace(/<[^>]+>/g, " ");
    for (const s of ["81 Total users", "81 Existing", "23 Denied", "7 Admins"]) {
      expect(text.replace(/\s+/g, " ")).toContain(s);
    }
  });

  test("user distribution includes new signups; users by type splits clinicians and triage", () => {
    const html = render({});
    expect(block(html, "statistics-distribution")).toContain("New signups 42");
    const byType = block(html, "statistics-by-type");
    expect(byType).toContain("Clinicians 55");
    expect(byType).toContain("Triage 26");
  });

  test("top 5 specialties in the order given, each with its count", () => {
    const top = [
      { specialty: "Cardiology", count: 9 },
      { specialty: "Neurology", count: 4 },
    ];
    const text = block(render({ topSpecialties: top }), "statistics-top-specialties");
    expect(text).toContain("Top 5 clinician specialties");
    expect(text.indexOf("Cardiology 9")).toBeLessThan(text.indexOf("Neurology 4"));
  });

  test("no specialties yet: says so", () => {
    expect(block(render({}), "statistics-top-specialties")).toContain("No approved clinicians with a specialty yet.");
  });

  test("activity: orders, notifications, signups in the last 7 and 30 days", () => {
    const text = block(render({}), "statistics-activity");
    expect(text).toContain("Medical orders 311");
    expect(text).toContain("Notifications sent 417");
    expect(text).toContain("Signups in the last 7 days 13");
    expect(text).toContain("Signups in the last 30 days 36");
  });

  test("Export CSV is offered", () => {
    expect(render({})).toContain("Export CSV");
  });

  test("loading and error states", () => {
    expect(render({ summary: null, isLoading: true })).toContain("Loading statistics");
    expect(render({ summary: null, error: "Could not load the statistics." })).toContain(
      "Could not load the statistics.",
    );
  });
});
