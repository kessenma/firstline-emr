// apps/web/lib/admin/callLog.ts
//
// The admin call log (app/api/admin/GET/call-logs): every staff call on the server, newest first,
// paginated by offset, with all participants.
//
// On a demo each visitor sees the calls of the seeded clinic and of their own accounts: a call
// started by, or ringing, another visitor's copy is left out of the rows and of the total
// (lib/demo/visitorLists.ts, docs/features/demo-per-visitor.md). Off a demo no condition is added.

import { and, desc, eq, gte, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { calls, callParticipants, users } from "@/db/schema";
import { isDemo } from "@/lib/demo/config";
import { anotherVisitorsRow, notAnotherVisitorsRow } from "@/lib/demo/visitorLists";

// Only accept a value the enum actually has — an unknown string would make
// Postgres error on the comparison rather than return an empty page.
const VALID_STATUSES = [
  "ringing",
  "active",
  "completed",
  "missed",
  "declined",
  "canceled",
  "failed",
] as const;
type CallStatus = (typeof VALID_STATUSES)[number];

export interface CallLogQuery {
  page: number;
  limit: number;
  status?: string | null;
  days?: number;
}

/** Calls the viewer may see on a demo: none started by or ringing another visitor's copy. */
export function notAnotherVisitorsCall(viewerId: string): SQL {
  return sql`(${notAnotherVisitorsRow(calls.initiatorId, viewerId)} and not exists (
    select 1 from ${callParticipants}
     where ${callParticipants.callId} = ${calls.id}
       and ${anotherVisitorsRow(callParticipants.userId, viewerId)}))`;
}

/** The demo-only part of the call log's condition (undefined off a demo). */
export async function demoCallFilter(viewerId: string): Promise<SQL | undefined> {
  return (await isDemo()) ? notAnotherVisitorsCall(viewerId) : undefined;
}

export async function readCallLog(viewerId: string, query: CallLogQuery) {
  const { page, limit } = query;
  const conditions: SQL[] = [];

  if (query.status && VALID_STATUSES.includes(query.status as CallStatus)) {
    conditions.push(eq(calls.status, query.status as CallStatus));
  }

  const days = query.days ?? 0;
  if (Number.isFinite(days) && days > 0) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    conditions.push(gte(calls.startedAt, since));
  }

  const visible = await demoCallFilter(viewerId);
  if (visible) conditions.push(visible);

  const where = conditions.length ? and(...conditions) : undefined;

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(calls)
    .where(where);

  const total = countRow?.count ?? 0;
  const pagination = { total, page, limit, totalPages: Math.ceil(total / limit) };

  const rows = await db
    .select({
      id: calls.id,
      kind: calls.kind,
      status: calls.status,
      initiatorId: calls.initiatorId,
      isGroupCall: calls.isGroupCall,
      startedAt: calls.startedAt,
      answeredAt: calls.answeredAt,
      endedAt: calls.endedAt,
      durationSeconds: calls.durationSeconds,
      endReason: calls.endReason,
    })
    .from(calls)
    .where(where)
    .orderBy(desc(calls.startedAt))
    .limit(limit)
    .offset((page - 1) * limit);

  if (rows.length === 0) return { calls: [], pagination };

  // Hydrate participants in one round trip rather than per call, mirroring
  // getCallHistory().
  const callIds = rows.map((r) => r.id);
  const participants = await db
    .select({
      callId: callParticipants.callId,
      userId: callParticipants.userId,
      role: callParticipants.role,
      status: callParticipants.status,
      joinedAt: callParticipants.joinedAt,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      image: users.image,
      accountType: users.accountType,
    })
    .from(callParticipants)
    .innerJoin(users, eq(users.id, callParticipants.userId))
    .where(inArray(callParticipants.callId, callIds));

  const byCall = new Map<string, typeof participants>();
  for (const p of participants) {
    const list = byCall.get(p.callId) ?? [];
    list.push(p);
    byCall.set(p.callId, list);
  }

  return {
    calls: rows.map((r) => {
      const people = byCall.get(r.id) ?? [];
      const caller = people.find((p) => p.userId === r.initiatorId);
      return {
        callId: r.id,
        kind: r.kind,
        status: r.status,
        isGroupCall: r.isGroupCall,
        startedAt: r.startedAt,
        answeredAt: r.answeredAt,
        endedAt: r.endedAt,
        durationSeconds: r.durationSeconds,
        endReason: r.endReason,
        caller: caller
          ? {
              id: caller.userId,
              name: `${caller.firstName} ${caller.lastName}`.trim(),
              email: caller.email,
              image: caller.image,
              accountType: caller.accountType,
            }
          : null,
        callees: people
          .filter((p) => p.role === "callee")
          .map((p) => ({
            id: p.userId,
            name: `${p.firstName} ${p.lastName}`.trim(),
            email: p.email,
            image: p.image,
            accountType: p.accountType,
            status: p.status,
            joinedAt: p.joinedAt,
          })),
      };
    }),
    pagination,
  };
}
