// lib/anesthesia/round2Export.ts
// Anesthesia round 2 in a patient's export (GET /api/patient/{id}/export;
// docs/features/anesthesia/round-2/contract.md, "Backup, export, delete, demo"): the drips and
// the handoffs of each case, inside that case, and the patient's requests for anesthesia beside
// the cases. Struck entries are included and marked as such, like every entry.
//
// Anonymous leaves out who, as export.ts does for the rest of the record: authors, who struck,
// account and device ids, who took over after the case, and who asked for, held and closed a
// request. What was done and when stays. Pure apart from the loader.
import { asc, eq } from "drizzle-orm";
import type { AnesthesiaRequestRow, CaseHandoffRow, CaseInfusionStepRow } from "@firstline/shared/anesthesia";
import type { db as appDb } from "@/db";
import { anesthesiaRequests, caseHandoffs, caseInfusionSteps } from "@/db/schema";
import type { ExportAnesthesiaCase } from "./export";
import { toHandoffRow, toInfusionStepRow, toRequestRow } from "./round2Rows";

type Db = Pick<typeof appDb, "select">;

/** A patient's round 2 rows, as the export loads them. */
export interface Round2ExportRows {
  infusionSteps: CaseInfusionStepRow[];
  handoffs: CaseHandoffRow[];
  requests: AnesthesiaRequestRow[];
}

/** A case of the export with its drips and handoffs. */
export type ExportAnesthesiaCaseRound2 = ExportAnesthesiaCase & {
  /** One entry per start, change of rate and stop, oldest first. Put together with `infusionsOf`. */
  infusionSteps: CaseInfusionStepRow[];
  /** Where the patient went and who took over, oldest first. */
  handoffs: CaseHandoffRow[];
};

export async function loadRound2ForExport(db: Db, patientId: string): Promise<Round2ExportRows> {
  const [steps, handoffs, requests] = await Promise.all([
    db
      .select()
      .from(caseInfusionSteps)
      .where(eq(caseInfusionSteps.patientId, patientId))
      .orderBy(asc(caseInfusionSteps.happenedAt), asc(caseInfusionSteps.enteredAt), asc(caseInfusionSteps.id)),
    db
      .select()
      .from(caseHandoffs)
      .where(eq(caseHandoffs.patientId, patientId))
      .orderBy(asc(caseHandoffs.happenedAt), asc(caseHandoffs.enteredAt), asc(caseHandoffs.id)),
    db
      .select()
      .from(anesthesiaRequests)
      .where(eq(anesthesiaRequests.patientId, patientId))
      .orderBy(asc(anesthesiaRequests.askedAt), asc(anesthesiaRequests.id)),
  ]);
  return {
    infusionSteps: steps.map(toInfusionStepRow),
    handoffs: handoffs.map(toHandoffRow),
    requests: requests.map(toRequestRow),
  };
}

type Named = {
  authorId: string | null;
  authorName: string;
  deviceId: string;
  struckById: string | null;
  struckByName: string | null;
  uploadedById: string | null;
};

function withoutWho<T extends Named>(row: T): T {
  return { ...row, authorId: null, authorName: "", deviceId: "", struckById: null, struckByName: null, uploadedById: null };
}

/** Each case with its own drips and handoffs. A case without any gets two empty lists. */
export function withRound2(
  cases: readonly ExportAnesthesiaCase[],
  rows: Pick<Round2ExportRows, "infusionSteps" | "handoffs"> | null | undefined,
  mode: "full" | "anon",
): ExportAnesthesiaCaseRound2[] {
  const steps = rows?.infusionSteps ?? [];
  const handoffs = rows?.handoffs ?? [];
  return cases.map((record) => {
    const ownSteps = steps.filter((s) => s.caseId === record.case.id);
    const ownHandoffs = handoffs.filter((h) => h.caseId === record.case.id);
    return {
      ...record,
      infusionSteps: mode === "full" ? ownSteps : ownSteps.map(withoutWho),
      handoffs:
        mode === "full"
          ? ownHandoffs
          : ownHandoffs.map((h) => ({ ...withoutWho(h), receiverUserId: null, receiverName: null, receiverRole: null })),
    };
  });
}

/** The patient's requests for anesthesia, oldest first. */
export function serializeAnesthesiaRequests(
  rows: readonly AnesthesiaRequestRow[] | null | undefined,
  mode: "full" | "anon",
): AnesthesiaRequestRow[] {
  const list = rows ?? [];
  if (mode === "full") return [...list];
  return list.map((r) => ({
    ...r,
    askedById: null,
    askedByName: "",
    heldById: null,
    heldByName: null,
    closedById: null,
    closedByName: null,
  }));
}
