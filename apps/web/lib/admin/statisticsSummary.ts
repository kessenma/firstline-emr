// apps/web/lib/admin/statisticsSummary.ts
//
// The numbers at the top of the admin Statistics section (GET /api/admin/GET/statistics/summary),
// the same ones the phone's Statistics screen shows
// (apps/mobile/src/viewModels/admin/useStatisticsViewModel.ts, USER_COUNTS_SQL):
//
//   - Total / Existing: approved accounts (authorized = true); Clinicians and Triage split them.
//   - New signups: accounts waiting for approval. Sign-up stores authorized as null
//     (app/api/auth/signup/route.ts), so null is "waiting".
//   - Denied: authorized = false with a denial date.
//   - Admins: rows of the admins table.
//   - Last week / last month signups: accounts created in the last 7 / 30 days.
//   - Medical orders and notifications sent: rows of med_orders and user_notifications, as the
//     Medical Orders and notifications lists count them.
//
// On a demo each visitor counts the seeded clinic and their own accounts and patient copies,
// never other visitors' (lib/demo/visitorTargets.ts, lib/demo/spaceFilter.ts). Off a demo no
// condition is added.

import { and, count, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { admins, medOrders, notifications, userNotifications, users } from "@/db/schema";
import type { StatisticsData } from "@firstline/shared/admin";
import { countFromGroups } from "@/lib/admin/accountTabs";
import { readDoctorSpecialtyCounts } from "@/lib/admin/doctorSpecialtyCounts";
import { demoVisitorFilter, demoVisitorRowFilter } from "@/lib/demo/visitorTargets";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Who is asking: their id (visitor rule) and their demo space (patient copies). */
export interface StatisticsViewer {
  userId: string;
  demoSpace?: string | null;
}

/** The start of the "last week" and "last month" windows. */
export function signupWindows(now: Date): { weekStart: Date; monthStart: Date } {
  return {
    weekStart: new Date(now.getTime() - 7 * DAY_MS),
    monthStart: new Date(now.getTime() - 30 * DAY_MS),
  };
}

const n = (v: unknown): number => Number(v) || 0;

export async function readStatisticsSummary(
  viewer: StatisticsViewer,
  now: Date = new Date(),
): Promise<StatisticsData> {
  const visible = await demoVisitorFilter(viewer.userId);
  const { weekStart, monthStart } = signupWindows(now);

  // Approved accounts per account type: total, clinicians, triage.
  const approvedGroups = await db
    .select({ accountType: users.accountType, count: count() })
    .from(users)
    .where(and(eq(users.authorized, true), visible))
    .groupBy(users.accountType);
  const approved = countFromGroups(approvedGroups);

  // Waiting, denied and recent accounts in one pass.
  const [states] = await db
    .select({
      waiting: sql<number>`count(*) filter (where ${isNull(users.authorized)})`,
      denied: sql<number>`count(*) filter (where ${and(eq(users.authorized, false), isNotNull(users.denialDate))})`,
      lastWeek: sql<number>`count(*) filter (where ${gte(users.createdAt, weekStart)})`,
      lastMonth: sql<number>`count(*) filter (where ${gte(users.createdAt, monthStart)})`,
    })
    .from(users)
    .where(visible);

  const [adminRow] = await db
    .select({ count: count() })
    .from(admins)
    .innerJoin(users, eq(admins.userId, users.id))
    .where(visible);

  const [ordersRow] = await db
    .select({ count: count() })
    .from(medOrders)
    .where(demoSpaceFilter(medOrders.demoSpace, viewer));

  const [notificationsRow] = await db
    .select({ count: count() })
    .from(userNotifications)
    .innerJoin(notifications, eq(userNotifications.notificationId, notifications.id))
    .where(await demoVisitorRowFilter(userNotifications.userId, viewer.userId));

  const specialtyBreakdown = (await readDoctorSpecialtyCounts(viewer.userId)).sort(
    (a, b) => b.count - a.count,
  );

  return {
    userCounts: {
      totalUsers: approved.all,
      newSignups: n(states?.waiting),
      existingUsers: approved.all,
      deniedUsers: n(states?.denied),
      adminUsers: n(adminRow?.count),
      doctorCount: approved.clinicians,
      triageCount: approved.triage,
    },
    specialtyBreakdown,
    activityMetrics: {
      medicalOrdersCount: n(ordersRow?.count),
      notificationsCount: n(notificationsRow?.count),
      lastWeekSignups: n(states?.lastWeek),
      lastMonthSignups: n(states?.lastMonth),
    },
    lastUpdated: now.toISOString(),
  };
}
