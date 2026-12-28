// lib/my-cases/durations.ts
// How long cases take (round 2, Q38; contract: Round 2, Case times and durations): the finished
// cases of the organization in the caller's space, read once per request, turned into the
// table `expectedMinutes` (@firstline/shared/my-cases) reads.
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import {
  durationStats,
  DURATION_FALLBACK_MINUTES,
  DURATION_MIN_CASES,
  type DurationsResponse,
  type DurationsTable,
  type FinishedCase,
  type SpecialtyMinutes,
} from "@firstline/shared/my-cases";
import { db } from "@/db";
import { caseAssignments, patients, surgicalCases } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { loadReadableScope, iso, type DbOrTx } from "./scope";
import { isLive } from "./list";

/** At most this many of the latest finished cases are read (each key keeps its latest 20). */
const READ_LIMIT = 2000;

export async function finishedCases(handle: DbOrTx, session: Pick<UserSession, "demoSpace">): Promise<FinishedCase[]> {
  const rows = await handle
    .select({ id: surgicalCases.id, operation: surgicalCases.operation, startedAt: surgicalCases.startedAt, endedAt: surgicalCases.endedAt })
    .from(surgicalCases)
    .innerJoin(patients, eq(patients.id, surgicalCases.patientId))
    .where(
      and(
        isNotNull(surgicalCases.startedAt),
        isNotNull(surgicalCases.endedAt),
        isNull(surgicalCases.cancelledAt),
        demoSpaceFilter(patients.demoSpace, session),
      ),
    )
    .orderBy(desc(surgicalCases.endedAt))
    .limit(READ_LIMIT);
  if (rows.length === 0) return [];
  const people = await handle
    .select()
    .from(caseAssignments)
    .where(and(inArray(caseAssignments.caseId, rows.map((r) => r.id)), eq(caseAssignments.role, "surgeon")));
  return rows.map((r) => ({
    operation: r.operation,
    surgeonIds: people.filter((a) => a.caseId === r.id && isLive(a) && a.userId).map((a) => a.userId!),
    startedAt: iso(r.startedAt)!,
    endedAt: iso(r.endedAt)!,
  }));
}

export async function durationsTable(
  handle: DbOrTx,
  session: Pick<UserSession, "demoSpace">,
  specialtyMinutes: SpecialtyMinutes,
): Promise<DurationsTable> {
  return { ...durationStats(await finishedCases(handle, session)), specialtyMinutes };
}

/** GET /api/my-cases/durations. */
export async function getDurations(missionId: string | null, session: UserSession): Promise<DurationsResponse> {
  const scope = await loadReadableScope(db, missionId, session);
  const table = await durationsTable(db, session, scope.settings.specialtyMinutes);
  return {
    missionId,
    minCases: DURATION_MIN_CASES,
    fallbackMinutes: DURATION_FALLBACK_MINUTES,
    specialtyMinutes: scope.settings.specialtyMinutes,
    operationSurgeon: table.operationSurgeon,
    operation: table.operation,
  };
}
