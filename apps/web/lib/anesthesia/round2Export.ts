// lib/anesthesia/round2Export.ts
// Anesthesia round 2 in a patient's export (GET /api/patient/{id}/export;
// docs/features/anesthesia/round-2/contract.md, "Backup, export, delete, demo"): the drips and
// the handoffs of each case, inside that case, and the patient's requests for anesthesia beside
// the cases. Struck entries are included and marked as such, like every entry.
//
// Anonymous leaves out who, as export.ts does for the rest of the record: authors, who struck,
// account and device ids, who took over after the case, and who asked for, held and closed a
// request. What was done and when stays. Pure apart from the loader.
//
// Phase 8 adds the kind of each case (an operation or a short case, and what a short case was
// for) and its paper pages. A paper page is told as a fact, when it was added and what kind of
// file it is: no export, full or anonymous, carries the picture or where it is stored.
import { and, asc, eq, isNotNull } from "drizzle-orm";
import {
  PAPER_PAGE_SOURCE,
  caseKindOf,
  shortCaseKindOf,
  type AnesthesiaRequestRow,
  type CaseHandoffRow,
  type CaseInfusionStepRow,
  type CaseKind,
  type ShortCaseKind,
} from "@firstline/shared/anesthesia";
import type { db as appDb } from "@/db";
import { anesthesiaRequests, caseHandoffs, caseInfusionSteps, patientMedia, surgicalCases } from "@/db/schema";
import type { ExportAnesthesiaCase } from "./export";
import { toHandoffRow, toInfusionStepRow, toRequestRow } from "./round2Rows";

type Db = Pick<typeof appDb, "select">;

/** A patient's round 2 rows, as the export loads them. */
export interface Round2ExportRows {
  infusionSteps: CaseInfusionStepRow[];
  handoffs: CaseHandoffRow[];
  requests: AnesthesiaRequestRow[];
  /** The kind of each of the patient's cases. Left out by a caller that did not load it: the cases are then sent as they are. */
  caseKinds?: ExportCaseKind[];
  /** The patient's paper pages, oldest first. */
  paperPages?: ExportPaperPageRow[];
}

export interface ExportCaseKind {
  caseId: string;
  kind: CaseKind;
  shortKind: ShortCaseKind | null;
}

/** A paper page as the loader reads it. The stored path is not read: the export never needs it. */
export interface ExportPaperPageRow {
  id: string;
  caseId: string;
  addedAt: string;
  contentType: string | null;
}

/** A paper page in the export: that it exists, when it was added and what kind of file it is. No picture. */
export type ExportPaperPage = Omit<ExportPaperPageRow, "caseId">;

/** A case of the export with its drips and handoffs. */
export type ExportAnesthesiaCaseRound2 = ExportAnesthesiaCase & {
  /** One entry per start, change of rate and stop, oldest first. Put together with `infusionsOf`. */
  infusionSteps: CaseInfusionStepRow[];
  /** Where the patient went and who took over, oldest first. */
  handoffs: CaseHandoffRow[];
  /** The photos of a paper record kept with this case, oldest first. Never the picture itself. */
  paperPages: ExportPaperPage[];
};

export async function loadRound2ForExport(db: Db, patientId: string): Promise<Round2ExportRows> {
  const [steps, handoffs, requests, kinds, pages] = await Promise.all([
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
    db
      .select({ id: surgicalCases.id, kind: surgicalCases.kind, shortKind: surgicalCases.shortKind })
      .from(surgicalCases)
      .where(eq(surgicalCases.patientId, patientId)),
    db
      .select({ id: patientMedia.id, caseId: patientMedia.caseId, uploadedAt: patientMedia.uploadedAt, contentType: patientMedia.contentType })
      .from(patientMedia)
      .where(and(eq(patientMedia.patientId, patientId), eq(patientMedia.source, PAPER_PAGE_SOURCE), isNotNull(patientMedia.caseId)))
      .orderBy(asc(patientMedia.uploadedAt), asc(patientMedia.id)),
  ]);
  return {
    infusionSteps: steps.map(toInfusionStepRow),
    handoffs: handoffs.map(toHandoffRow),
    requests: requests.map(toRequestRow),
    caseKinds: kinds.map((k) => ({ caseId: k.id, kind: caseKindOf(k.kind), shortKind: shortCaseKindOf(k) })),
    paperPages: pages.map((p) => ({ id: p.id, caseId: p.caseId as string, addedAt: p.uploadedAt.toISOString(), contentType: p.contentType })),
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

/**
 * Each case with its kind, its own drips and handoffs, and its paper pages. A case without any
 * gets empty lists, never a missing key. The kind is the same in both modes: it names no one.
 */
export function withRound2(
  cases: readonly ExportAnesthesiaCase[],
  rows: Pick<Round2ExportRows, "infusionSteps" | "handoffs" | "caseKinds" | "paperPages"> | null | undefined,
  mode: "full" | "anon",
): ExportAnesthesiaCaseRound2[] {
  const steps = rows?.infusionSteps ?? [];
  const handoffs = rows?.handoffs ?? [];
  const kinds = rows?.caseKinds ?? [];
  const pages = rows?.paperPages ?? [];
  return cases.map((record) => {
    const ownSteps = steps.filter((s) => s.caseId === record.case.id);
    const ownHandoffs = handoffs.filter((h) => h.caseId === record.case.id);
    const kind = kinds.find((k) => k.caseId === record.case.id);
    return {
      ...record,
      ...(kind ? { case: { ...record.case, kind: kind.kind, shortKind: kind.shortKind } } : {}),
      paperPages: pages.filter((p) => p.caseId === record.case.id).map(({ id, addedAt, contentType }) => ({ id, addedAt, contentType })),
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
