// apps/web/app/api/admin/GET/statistics/summary/summary.test.ts
//
// GET /api/admin/GET/statistics/summary: admins only, and the answer is the shared
// StatisticsData the phone's Statistics screen shows (counts, specialties, activity).
//
// No database: "@/db" is a recorder answering made-up counts per table. The SQL of each count
// runs against Postgres in lib/admin/statisticsSummary.db.test.ts.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import type { StatisticsData } from "@firstline/shared/admin";
import { DoctorSpecialtyList } from "@/data/doctorSpecialty.enum";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  accountType: TRIAGE,
  isAdmin: true,
  doctorSpecialty: [],
};
let current: Record<string, unknown> | null = ADMIN;

const [FIRST, SECOND] = Object.values(DoctorSpecialtyList) as string[];

const fake = routeDb({
  answer(table, params) {
    if (table === "users") {
      // The approved doctors' specialties (lib/admin/doctorSpecialtyCounts.ts).
      if (params.includes(CLINICIAN)) {
        return [{ doctorSpecialty: [SECOND] }, { doctorSpecialty: [SECOND, FIRST] }];
      }
      // Waiting, denied and recent accounts: one row of counts (no filter off a demo).
      if (params.length === 0) return [{ waiting: "4", denied: "2", lastWeek: "3", lastMonth: "6" }];
      // Approved accounts per account type.
      return [
        { accountType: CLINICIAN, count: 5 },
        { accountType: TRIAGE, count: 3 },
      ];
    }
    if (table === "admins") return [{ count: 2 }];
    // The catalogue's fields in use (lib/specialties/offered.ts): the eight orthopedic names.
    if (table === "specialty_fields") {
      return (Object.values(DoctorSpecialtyList) as string[]).map((name, i) => ({
        fieldKey: "orthopedics",
        fieldName: "Orthopedics",
        beta: false,
        id: `00000000-0000-4000-8000-00000000000${i}`,
        key: `k${i}`,
        name,
        onPatients: true,
      }));
    }
    if (table === "med_orders") return [{ count: 11 }];
    if (table === "user_notifications") return [{ count: 17 }];
    return [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

const savedDemo = process.env.DEMO_MODE;

afterAll(() => {
  process.env.DEMO_MODE = savedDemo;
  fake.handOver();
  dal.handOver();
});

beforeEach(() => {
  fake.reset();
  current = ADMIN;
  process.env.DEMO_MODE = "";
});

async function get(): Promise<Response> {
  const { NextRequest } = await import("next/server");
  const { GET } = await import("@/app/api/admin/GET/statistics/summary/route");
  return GET(new NextRequest("http://localhost:3456/api/admin/GET/statistics/summary"));
}

describe("statistics summary", () => {
  test("signed out: 401, nothing read", async () => {
    current = null;
    expect((await get()).status).toBe(401);
    expect(fake.reads).toHaveLength(0);
  });

  test("not an admin: 403, nothing read", async () => {
    current = { ...ADMIN, isAdmin: false };
    expect((await get()).status).toBe(403);
    expect(fake.reads).toHaveLength(0);
  });

  test("an admin gets the counts, the specialties and the activity", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const body = (await res.json()) as StatisticsData;
    expect(body.userCounts).toEqual({
      totalUsers: 8,
      newSignups: 4,
      existingUsers: 8,
      deniedUsers: 2,
      adminUsers: 2,
      doctorCount: 5,
      triageCount: 3,
    });
    expect(body.activityMetrics).toEqual({
      medicalOrdersCount: 11,
      notificationsCount: 17,
      lastWeekSignups: 3,
      lastMonthSignups: 6,
    });
    // Every specialty, most first.
    expect(body.specialtyBreakdown.slice(0, 2)).toEqual([
      { specialty: SECOND, count: 2 },
      { specialty: FIRST, count: 1 },
    ]);
    expect(body.specialtyBreakdown.length).toBe(Object.values(DoctorSpecialtyList).length);
    expect(Number.isNaN(Date.parse(String(body.lastUpdated)))).toBe(false);
    expect(new Set(fake.reads.map((r) => r.table))).toEqual(
      new Set(["users", "admins", "med_orders", "user_notifications", "specialty_fields"]),
    );
  });
});
