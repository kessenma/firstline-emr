// apps/web/components/patient-chart/clinical-lists/clinicalListsHelpers.ts
// Pure helpers for the chart's clinical lists (problems, surgeries, family history, allergies,
// medicines). The ones the phone shares live in @firstline/shared/clinical (chart.ts) and are
// re-exported here; the rest are web-only. No React, no fetch: unit-tested in
// clinicalListsHelpers.test.ts (shared ones in packages/shared/src/clinical/chart.test.ts).
import {
  CODE_SYSTEMS,
  isIcd10System,
  type ListItemInput,
  type ListItemRow,
  type PickedCode,
} from "@firstline/shared/clinical";

export {
  CHART_LIST_KINDS,
  KIND_COPY,
  SEVERITY_LABELS,
  allergyState,
  buildCreateInput,
  buildUpdate,
  detailLine,
  displayCode,
  draftFromItem,
  emptyDraft,
  groupForKind,
  isFromOldRecord,
  isIcd10System,
  noKnownAllergiesInput,
  sortByCreated,
  sourceLabel,
  statusChange,
  todayISO,
} from "@firstline/shared/clinical";
export type {
  AllergyState,
  BuildResult,
  KindCopy,
  ListItemDraft,
  PickedCode,
} from "@firstline/shared/clinical";

/** Is this ICD-10 code already on the patient's problem list (active or resolved)? */
export function problemWithCode(
  items: readonly ListItemRow[],
  code: string,
): ListItemRow | null {
  const want = code.trim().toUpperCase();
  return (
    items.find(
      (i) =>
        i.kind === "problem" &&
        i.status !== "entered_in_error" &&
        isIcd10System(i.codeSystem) &&
        (i.code ?? "").toUpperCase() === want,
    ) ?? null
  );
}

/** Create input for "add to problem list" from a note's ICD-10 pick (D6). */
export function problemFromIcd10(code: PickedCode, id?: string): ListItemInput {
  return {
    ...(id ? { id } : {}),
    kind: "problem",
    text: code.description.trim() || code.code,
    codeSystem: CODE_SYSTEMS.icd10cm,
    code: code.code,
    codeDisplay: code.description.trim() || null,
    status: "active",
  };
}

/** An old-column summary (one item per line) on one line, joined with "; " (the split rule). */
export function summaryOneLine(summary: string | null | undefined): string | null {
  if (!summary) return null;
  const lines = summary
    .split(/\r?\n|\r/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.length ? lines.join("; ") : null;
}

/** Replace or add rows by id (server answers win). */
export function mergeRows(current: readonly ListItemRow[], incoming: readonly ListItemRow[]): ListItemRow[] {
  const byId = new Map(current.map((r) => [r.id, r]));
  for (const row of incoming) byId.set(row.id, row);
  return Array.from(byId.values());
}
