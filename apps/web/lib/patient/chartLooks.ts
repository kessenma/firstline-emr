// apps/web/lib/patient/chartLooks.ts
//
// 24-hour looks (rules and wording: @firstline/shared/care-team chart-look.ts): starting one,
// the signed-in person's own running looks, the admin's list, and ending one early. Each start
// and early end is also written to the record of chart access (chartAccessRecord.ts).

import { and, desc, eq, gt, isNull, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { chartAccessGrants, patients, users } from "@/db/schema";
import {
  checkLookReason,
  lookEndsAt,
  type ChartAccessSource,
  type ChartLook,
} from "@firstline/shared/care-team";
import { getAnonymizedName } from "@firstline/shared/patient-utils";
import type { UserSession } from "@/lib/dal";
import { checkChartAccess } from "./chartAccessDb";
import { recordChartAccess } from "./chartAccessRecord";

export type StartLookResult =
  | { kind: "started"; look: ChartLook }
  | { kind: "running"; look: ChartLook }
  | { kind: "not-needed" }
  | { kind: "missing" }
  | { kind: "bad-reason"; message: string };

function lookOf(row: {
  id: string;
  patientId: string;
  reason: string;
  grantedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}): ChartLook {
  return {
    id: row.id,
    patientId: row.patientId,
    reason: row.reason,
    startedAt: row.grantedAt.toISOString(),
    endsAt: row.expiresAt.toISOString(),
    endedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
  };
}

const lookColumns = {
  id: chartAccessGrants.id,
  patientId: chartAccessGrants.patientId,
  reason: chartAccessGrants.reason,
  grantedAt: chartAccessGrants.grantedAt,
  expiresAt: chartAccessGrants.expiresAt,
  revokedAt: chartAccessGrants.revokedAt,
};

/** The person's own looks that are running now (all patients, or one). */
export async function myActiveLooks(
  userId: string,
  patientId?: string,
  now: Date = new Date(),
): Promise<ChartLook[]> {
  const rows = await db
    .select(lookColumns)
    .from(chartAccessGrants)
    .where(
      and(
        eq(chartAccessGrants.userId, userId),
        patientId ? eq(chartAccessGrants.patientId, patientId) : undefined,
        isNull(chartAccessGrants.revokedAt),
        gt(chartAccessGrants.expiresAt, now),
      ),
    )
    .orderBy(desc(chartAccessGrants.expiresAt));
  return rows.map(lookOf);
}

/**
 * Start a 24-hour look at a chart the rule refuses this person. A look already running is
 * returned as it is (a new one needs the old one to end); a chart the person may open anyway
 * needs none.
 */
export async function startChartLook(
  session: UserSession,
  patientId: string,
  reasonInput: unknown,
  source: ChartAccessSource,
  now: Date = new Date(),
): Promise<StartLookResult> {
  const check = await checkChartAccess(session, patientId);
  if (check.status === "missing") return { kind: "missing" };
  if (check.status === "allowed") {
    if (check.reason !== "allowed-chart-look") return { kind: "not-needed" };
    const [running] = await myActiveLooks(session.userId, patientId, now);
    if (running) return { kind: "running", look: running };
  }
  const reason = checkLookReason(reasonInput);
  if (!reason.ok) return { kind: "bad-reason", message: reason.message };

  const [row] = await db
    .insert(chartAccessGrants)
    .values({
      userId: session.userId,
      patientId,
      reason: reason.reason,
      grantedAt: now,
      expiresAt: lookEndsAt(now),
    })
    .returning(lookColumns);
  await recordChartAccess({
    userId: session.userId,
    patientId,
    action: "look",
    source,
    reason: reason.reason,
    occurredAt: now,
  });
  return { kind: "started", look: lookOf(row) };
}

export interface AdminLookRow extends ChartLook {
  user: { id: string; name: string | null; email: string | null };
  patient: { id: string; displayName: string };
}

/**
 * Every look running now, newest first (the admin's list). `visible` narrows it to the looks
 * the reader may see (a demo leaves other visitors' own accounts out).
 */
export async function activeLooksForAdmin(
  now: Date = new Date(),
  visible?: SQL,
): Promise<AdminLookRow[]> {
  const holder = alias(users, "holder");
  const rows = await db
    .select({
      ...lookColumns,
      userId: chartAccessGrants.userId,
      userFirstName: holder.firstName,
      userLastName: holder.lastName,
      userEmail: holder.email,
      patientFirstName: patients.firstName,
      patientLastName: patients.lastName,
    })
    .from(chartAccessGrants)
    .leftJoin(holder, eq(holder.id, chartAccessGrants.userId))
    .leftJoin(patients, eq(patients.id, chartAccessGrants.patientId))
    .where(and(isNull(chartAccessGrants.revokedAt), gt(chartAccessGrants.expiresAt, now), visible))
    .orderBy(desc(chartAccessGrants.grantedAt))
    .limit(500);
  return rows.map((r) => ({
    ...lookOf(r),
    user: {
      id: r.userId,
      name: [r.userFirstName, r.userLastName].filter(Boolean).join(" ").trim() || null,
      email: r.userEmail,
    },
    patient: { id: r.patientId, displayName: getAnonymizedName(r.patientFirstName, r.patientLastName) },
  }));
}

export type EndLookResult = { kind: "ended"; look: ChartLook } | { kind: "missing" } | { kind: "already-ended" };

/** An admin ends a running look now. The end goes into the record with the admin's reason. */
export async function endChartLook(
  admin: UserSession,
  lookId: string,
  reasonInput: unknown,
  source: ChartAccessSource,
  now: Date = new Date(),
): Promise<EndLookResult> {
  const [current] = await db
    .select({ ...lookColumns, userId: chartAccessGrants.userId })
    .from(chartAccessGrants)
    .where(eq(chartAccessGrants.id, lookId))
    .limit(1);
  if (!current) return { kind: "missing" };
  if (current.revokedAt || current.expiresAt <= now) return { kind: "already-ended" };

  const reason =
    typeof reasonInput === "string" && reasonInput.trim() ? reasonInput.replace(/\s+/g, " ").trim().slice(0, 500) : null;
  const [row] = await db
    .update(chartAccessGrants)
    .set({ revokedAt: now, revokedBy: admin.userId, revokeReason: reason })
    .where(and(eq(chartAccessGrants.id, lookId), isNull(chartAccessGrants.revokedAt)))
    .returning(lookColumns);
  if (!row) return { kind: "already-ended" };

  const [holder] = await db
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(eq(users.id, current.userId))
    .limit(1);
  const holderName =
    [holder?.firstName, holder?.lastName].filter(Boolean).join(" ").trim() || holder?.email || "an account";
  await recordChartAccess({
    userId: admin.userId,
    patientId: current.patientId,
    action: "look-ended",
    source,
    reason: `Ended the 24-hour look of ${holderName}${reason ? `: ${reason}` : ""}`,
    occurredAt: now,
  });
  return { kind: "ended", look: lookOf(row) };
}
