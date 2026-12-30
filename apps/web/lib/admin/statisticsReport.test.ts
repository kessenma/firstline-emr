// apps/web/lib/admin/statisticsReport.test.ts
import { describe, expect, test } from "bun:test";
import type { StatisticsData } from "@firstline/shared/admin";
import { statisticsCsv, topSpecialties } from "./statisticsReport";

const SUMMARY: StatisticsData = {
  userCounts: {
    totalUsers: 8,
    newSignups: 4,
    existingUsers: 8,
    deniedUsers: 2,
    adminUsers: 2,
    doctorCount: 5,
    triageCount: 3,
  },
  specialtyBreakdown: [
    { specialty: "Surgery", count: 1 },
    { specialty: "Cardiology", count: 3 },
    { specialty: "Dermatology", count: 0 },
    { specialty: "Neurology", count: 2 },
    { specialty: "Oncology", count: 1 },
    { specialty: "Pediatrics", count: 1 },
    { specialty: "Urology", count: 1 },
  ],
  activityMetrics: { medicalOrdersCount: 11, notificationsCount: 17, lastWeekSignups: 3, lastMonthSignups: 6 },
  lastUpdated: "2026-12-29T12:00:00.000Z",
};

describe("top specialties", () => {
  test("the 5 with the most clinicians, none at 0, most first", () => {
    const top = topSpecialties(SUMMARY.specialtyBreakdown);
    expect(top).toHaveLength(5);
    expect(top[0]).toEqual({ specialty: "Cardiology", count: 3 });
    expect(top[1]).toEqual({ specialty: "Neurology", count: 2 });
    expect(top.every((s) => s.count > 0)).toBe(true);
  });

  test("fewer than 5 with clinicians: only those", () => {
    expect(topSpecialties([{ specialty: "A", count: 0 }, { specialty: "B", count: 1 }])).toEqual([
      { specialty: "B", count: 1 },
    ]);
  });
});

describe("statistics CSV", () => {
  const csv = statisticsCsv(SUMMARY, [
    { specialty: "Orthopedics", count: 4 },
    { specialty: "Dermatology", count: 0 },
  ]);
  const lines = csv.split("\n");

  test("a header, then one row per number, every cell quoted", () => {
    expect(lines[0]).toBe('"Section","Item","Value"');
    expect(lines.every((l) => /^"[^"]*","[^"]*","[^"]*"$/.test(l))).toBe(true);
  });

  test("user counts, with new signups and the account-type split", () => {
    expect(lines).toContain('"Users","Total users","8"');
    expect(lines).toContain('"Users","New signups","4"');
    expect(lines).toContain('"Users","Denied","2"');
    expect(lines).toContain('"Users","Admins","2"');
    expect(lines).toContain('"Users","Clinicians","5"');
    expect(lines).toContain('"Users","Triage","3"');
  });

  test("every clinician and patient specialty with a count, none at 0", () => {
    expect(lines).toContain('"Clinician specialties","Cardiology","3"');
    expect(lines).toContain('"Clinician specialties","Urology","1"');
    expect(lines.some((l) => l.includes('"Dermatology"'))).toBe(false);
    expect(lines).toContain('"Patient specialties","Orthopedics","4"');
  });

  test("activity: orders, notifications, signups last week and month", () => {
    expect(lines).toContain('"Activity","Medical orders","11"');
    expect(lines).toContain('"Activity","Notifications sent","17"');
    expect(lines).toContain('"Activity","Signups in the last 7 days","3"');
    expect(lines).toContain('"Activity","Signups in the last 30 days","6"');
  });

  test("when it was made", () => {
    expect(lines).toContain('"Report","Generated","2026-12-29T12:00:00.000Z"');
  });

  test("a quote inside a name is doubled", () => {
    const odd = statisticsCsv({ ...SUMMARY, specialtyBreakdown: [{ specialty: 'Say "hi"', count: 1 }] }, []);
    expect(odd).toContain('"Clinician specialties","Say ""hi""","1"');
  });
});
