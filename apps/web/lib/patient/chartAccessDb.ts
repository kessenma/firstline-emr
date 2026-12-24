// Docs: https://docs.firstline.care/developers/access-control/
// apps/web/lib/patient/chartAccessDb.ts
//
// Database lookups and route helpers for the chart access rule
// (rule and reasons: chartAccess.ts).

import { NextResponse } from "next/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { chartAccessGrants, patientCareTeam, patients } from "@/db/schema";
import {
  canChangePatientSpecialties,
  SPECIALTY_CHANGE_DENIED_MESSAGE,
  type ChartAccessCareTeamMember,
} from "@firstline/shared/care-team";
import { getAnonymizedName } from "@firstline/shared/patient-utils";
import type { UserSession } from "@/lib/dal";
import { chartAccessFor, inSameDemoSpace, isRefusedSpecialtyChange, type ChartFacts } from "./chartAccess";
import { recordChartUse } from "./chartAccessRecord";
import { patientSpecialtyNames } from "@/lib/specialties/read";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ChartFactsWithName extends ChartFacts {
  firstName: string | null;
  lastName: string | null;
  /** The running 24-hour looks at this chart: who, and until when. */
  looks: { userId: string; expiresAt: Date }[];
  /** Demo servers only: the visitor space the patient belongs to (null: the organization's). */
  demoSpace: string | null;
}

/** The 24-hour looks at a patient's chart that are running now. */
export async function loadActiveLooks(
  patientId: string,
  now: Date = new Date(),
): Promise<{ userId: string; expiresAt: Date }[]> {
  if (!UUID.test(patientId)) return [];
  return db
    .select({ userId: chartAccessGrants.userId, expiresAt: chartAccessGrants.expiresAt })
    .from(chartAccessGrants)
    .where(
      and(
        eq(chartAccessGrants.patientId, patientId),
        isNull(chartAccessGrants.revokedAt),
        gt(chartAccessGrants.expiresAt, now),
      ),
    );
}

/** The chart rule's inputs for one patient, or null when there is no such patient. */
export async function loadChartFacts(patientId: string): Promise<ChartFactsWithName | null> {
  if (!UUID.test(patientId)) return null;
  const [row] = await db
    .select({
      specialties: patientSpecialtyNames(),
      careTeam: patients.careTeam,
      firstName: patients.firstName,
      lastName: patients.lastName,
      demoSpace: patients.demoSpace,
    })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  if (!row) return null;
  const team = await db
    .select({ userId: patientCareTeam.userId })
    .from(patientCareTeam)
    .where(and(eq(patientCareTeam.patientId, patientId), isNull(patientCareTeam.removedAt)));
  const looks = await loadActiveLooks(patientId);
  return {
    specialties: Array.isArray(row.specialties) ? (row.specialties as string[]) : null,
    careTeam: Array.isArray(row.careTeam)
      ? (row.careTeam as unknown as ChartAccessCareTeamMember[])
      : null,
    careTeamUserIds: team.map((t) => t.userId),
    lookUserIds: looks.map((l) => l.userId),
    looks,
    firstName: row.firstName ?? null,
    lastName: row.lastName ?? null,
    demoSpace: row.demoSpace ?? null,
  };
}

/** Users who lead the patient's care team now (active rows with is_lead). */
export async function loadCareTeamLeadIds(patientId: string): Promise<string[]> {
  if (!UUID.test(patientId)) return [];
  const rows = await db
    .select({ userId: patientCareTeam.userId })
    .from(patientCareTeam)
    .where(
      and(
        eq(patientCareTeam.patientId, patientId),
        eq(patientCareTeam.isLead, true),
        isNull(patientCareTeam.removedAt),
      ),
    );
  return rows.map((r) => r.userId);
}

function viewerOf(session: UserSession) {
  return {
    userId: session.userId,
    email: session.email,
    accountType: session.accountType,
    isAdmin: session.isAdmin,
    doctorSpecialty: session.doctorSpecialty,
    demoSpace: session.demoSpace,
  };
}

export type ChartCheck =
  | {
      status: "allowed";
      reason: string;
      /** Set when only a 24-hour look opens the chart: when it ends. */
      lookEndsAt?: string;
    }
  | { status: "missing" }
  | { status: "denied"; message: string | null; reason: string; displayName: string };

/** Applies the chart rule for a signed-in session and a patient id. */
export async function checkChartAccess(
  session: UserSession,
  patientId: string,
): Promise<ChartCheck> {
  const facts = await loadChartFacts(patientId);
  if (!facts) return { status: "missing" };
  // A demo visitor's own patients exist for that visitor only, and the seeded clinic's for
  // everyone else (lib/demo/spaces.ts): any other chart is answered as missing. Every space is
  // null on an organization's server.
  if (!inSameDemoSpace(session, facts.demoSpace)) return { status: "missing" };
  const result = chartAccessFor(viewerOf(session), facts);
  if (result.allowed) {
    if (result.reason !== "allowed-chart-look") return { status: "allowed", reason: result.reason };
    const ends = facts.looks
      .filter((l) => l.userId === session.userId)
      .reduce<Date | null>((max, l) => (!max || l.expiresAt > max ? l.expiresAt : max), null);
    return { status: "allowed", reason: result.reason, lookEndsAt: ends?.toISOString() };
  }
  return {
    status: "denied",
    message: result.message,
    reason: result.reason,
    displayName: getAnonymizedName(facts.firstName, facts.lastName),
  };
}

export const PATIENT_NOT_FOUND = "Patient Not Found";

/**
 * 404 for a chart the session can't open (and for a missing patient), else null. A request it
 * lets through is written to the record of chart access (chartAccessRecord.ts recordChartUse):
 * a read as an open, anything else as a change.
 */
export async function denyUnlessChartAccess(
  session: UserSession,
  patientId: string,
  request: Request,
): Promise<NextResponse | null> {
  const check = await checkChartAccess(session, patientId);
  if (check.status === "allowed") {
    await recordChartUse(session.userId, patientId, request);
    return null;
  }
  return NextResponse.json({ error: PATIENT_NOT_FOUND }, { status: 404 });
}

/**
 * Like denyUnlessChartAccess, but a chart the session can't open answers 403
 * with what the join prompt needs (the anonymised name and the rule's
 * message). Only the chart's own GET uses it. On success it hands back the
 * check, which says how the chart opened (e.g. through a 24-hour look).
 */
export async function checkWithJoinPrompt(
  session: UserSession,
  patientId: string,
): Promise<{ denied: NextResponse } | { allowed: Extract<ChartCheck, { status: "allowed" }> }> {
  const check = await checkChartAccess(session, patientId);
  if (check.status === "allowed") return { allowed: check };
  if (check.status === "missing") {
    return { denied: NextResponse.json({ error: PATIENT_NOT_FOUND }, { status: 404 }) };
  }
  return {
    denied: NextResponse.json(
      {
        error: "Join this patient's care team to open the chart",
        // canLook: the person may instead look at the chart for 24 hours with a
        // reason (POST /api/patient/{id}/chart-look).
        chartAccess: { allowed: false, reason: check.reason, message: check.message, canLook: true },
        patient: { id: patientId, displayName: check.displayName },
      },
      { status: 403 },
    ),
  };
}

export async function denyWithJoinPrompt(
  session: UserSession,
  patientId: string,
): Promise<NextResponse | null> {
  const result = await checkWithJoinPrompt(session, patientId);
  return "denied" in result ? result.denied : null;
}

/**
 * 403 when the update would change the patient's specialties and the session
 * may not (only triage, coordinators and admins do), else null. `next` is the
 * update's specialties (undefined when it doesn't set them). A missing patient
 * passes here; the route answers it.
 */
export async function denySpecialtyChange(
  session: UserSession,
  patientId: string,
  next: unknown,
): Promise<NextResponse | null> {
  if (next === undefined || canChangePatientSpecialties(session)) return null;
  const facts = await loadChartFacts(patientId);
  if (!facts) return null;
  if (!isRefusedSpecialtyChange(session, facts.specialties, next)) return null;
  return NextResponse.json({ error: SPECIALTY_CHANGE_DENIED_MESSAGE }, { status: 403 });
}
