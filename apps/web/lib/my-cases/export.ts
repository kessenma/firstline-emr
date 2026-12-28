// lib/my-cases/export.ts
// A patient's planned cases in their export (GET /api/patient/{id}/export; contract: Backup,
// export, delete, demo): day, room, operation, status and the people (names and roles).
// Anonymous leaves the people out. Pure apart from the loader.
import { asc, eq, inArray, isNotNull, and } from "drizzle-orm";
import type { AssignmentRole } from "@firstline/shared/my-cases";
import { caseAssignments, surgicalCases } from "@/db/schema";
import type { DbOrTx } from "./scope";

export interface ExportPlannedCase {
  id: string;
  plannedOn: string;
  room: string | null;
  operation: string;
  status: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  people: Array<{ name: string; role: AssignmentRole }>;
}

/** The patient's cases that were on a list (a day), oldest day first, with the live people. */
export async function loadPlannedCases(handle: DbOrTx, patientId: string): Promise<ExportPlannedCase[]> {
  const cases = await handle
    .select()
    .from(surgicalCases)
    .where(and(eq(surgicalCases.patientId, patientId), isNotNull(surgicalCases.plannedOn)))
    .orderBy(asc(surgicalCases.plannedOn), asc(surgicalCases.createdAt));
  if (cases.length === 0) return [];
  const people = await handle
    .select()
    .from(caseAssignments)
    .where(inArray(caseAssignments.caseId, cases.map((c) => c.id)))
    .orderBy(asc(caseAssignments.createdAt));
  return cases.map((c) => ({
    id: c.id,
    plannedOn: c.plannedOn!,
    room: c.room,
    operation: c.operation,
    status: c.cancelledAt ? "cancelled" : c.status,
    cancelledAt: c.cancelledAt ? c.cancelledAt.toISOString() : null,
    cancelReason: c.cancelReason,
    people: people
      .filter((a) => a.caseId === c.id && a.state === "on" && a.publishedAt && !a.removedAt)
      .map((a) => ({ name: a.name, role: a.role })),
  }));
}

export function serializePlannedCases(
  rows: readonly ExportPlannedCase[] | null | undefined,
  mode: "full" | "anon",
): ExportPlannedCase[] {
  const list = rows ?? [];
  return mode === "full" ? list.map((c) => ({ ...c, people: [...c.people] })) : list.map((c) => ({ ...c, people: [] }));
}
