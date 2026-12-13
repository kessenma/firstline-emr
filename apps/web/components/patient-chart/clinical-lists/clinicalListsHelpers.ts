// apps/web/components/patient-chart/clinical-lists/clinicalListsHelpers.ts
// Pure helpers for the chart's clinical lists (problems, surgeries, family history, allergies,
// medicines). No React, no fetch: unit-tested in clinicalListsHelpers.test.ts.
import {
  CODE_SYSTEMS,
  NO_KNOWN_ALLERGIES,
  isNoKnownAllergies,
  validateCreateListItems,
  validateUpdateListItem,
  type AllergySeverity,
  type ListItemInput,
  type ListItemKind,
  type ListItemRow,
  type ListItemSource,
  type UpdateListItemRequest,
} from "@firstline/shared/clinical";

/** Display order of the chart sections. */
export const CHART_LIST_KINDS: readonly ListItemKind[] = [
  "problem",
  "surgery",
  "family_history",
  "allergy",
  "medication",
];

export interface KindCopy {
  title: string;
  /** Singular noun for buttons ("Add problem"). */
  noun: string;
  textLabel: string;
  textPlaceholder: string;
  empty: string;
  /** Heading for inactive rows. */
  inactiveTitle: string;
  markInactive: string;
  markActive: string;
  startDateLabel: string | null;
  endDateLabel: string | null;
}

export const KIND_COPY: Record<ListItemKind, KindCopy> = {
  problem: {
    title: "Problems",
    noun: "problem",
    textLabel: "Problem",
    textPlaceholder: "e.g. Type 2 diabetes",
    empty: "No problems recorded.",
    inactiveTitle: "Resolved",
    markInactive: "Mark resolved",
    markActive: "Mark active",
    startDateLabel: "Onset",
    endDateLabel: "Resolved",
  },
  surgery: {
    title: "Surgeries",
    noun: "surgery",
    textLabel: "Surgery",
    textPlaceholder: "e.g. Appendectomy",
    empty: "No surgeries recorded.",
    inactiveTitle: "Inactive",
    markInactive: "Mark inactive",
    markActive: "Mark active",
    startDateLabel: "Date",
    endDateLabel: null,
  },
  family_history: {
    title: "Family history",
    noun: "family history",
    textLabel: "Condition",
    textPlaceholder: "e.g. Heart disease",
    empty: "No family history recorded.",
    inactiveTitle: "Inactive",
    markInactive: "Mark inactive",
    markActive: "Mark active",
    startDateLabel: null,
    endDateLabel: null,
  },
  allergy: {
    title: "Allergies",
    noun: "allergy",
    textLabel: "Allergy",
    textPlaceholder: "e.g. Penicillin",
    empty: "No allergies recorded. Ask the patient and record the answer.",
    inactiveTitle: "Inactive",
    markInactive: "Mark inactive",
    markActive: "Mark active",
    startDateLabel: null,
    endDateLabel: null,
  },
  medication: {
    title: "Medicines",
    noun: "medicine",
    textLabel: "Medicine",
    textPlaceholder: "e.g. Metformin",
    empty: "No current medicines recorded.",
    inactiveTitle: "Previous medicines",
    markInactive: "Mark stopped",
    markActive: "Mark current",
    startDateLabel: "Started",
    endDateLabel: "Stopped",
  },
};

export const SEVERITY_LABELS: Record<AllergySeverity, string> = {
  mild: "Mild",
  moderate: "Moderate",
  severe: "Severe",
};

/** Small label next to a row, or null for rows a clinician entered here. */
export function sourceLabel(source: ListItemSource): string | null {
  switch (source) {
    case "legacy_text":
    case "legacy_app":
      return "From old record";
    case "patient":
      return "From patient";
    case "import":
      return "Imported";
    default:
      return null;
  }
}

export function isFromOldRecord(item: Pick<ListItemRow, "source">): boolean {
  return item.source === "legacy_text" || item.source === "legacy_app";
}

function createdMs(item: Pick<ListItemRow, "createdAt">): number {
  const t = Date.parse(item.createdAt);
  return Number.isNaN(t) ? 0 : t;
}

/** Creation order, the same order the old text summaries use. */
export function sortByCreated<T extends Pick<ListItemRow, "createdAt">>(items: readonly T[]): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => createdMs(a.item) - createdMs(b.item) || a.index - b.index)
    .map(({ item }) => item);
}

/** One kind's visible rows, split by status. entered_in_error rows are never shown. */
export function groupForKind(
  items: readonly ListItemRow[],
  kind: ListItemKind,
): { active: ListItemRow[]; inactive: ListItemRow[] } {
  const ofKind = sortByCreated(items.filter((i) => i.kind === kind));
  return {
    active: ofKind.filter((i) => i.status === "active"),
    inactive: ofKind.filter((i) => i.status === "inactive"),
  };
}

export interface AllergyState {
  /** Active allergies other than the "no known allergies" row. */
  realActive: ListItemRow[];
  /** The active "no known allergies" row, if any. */
  activeNka: ListItemRow | null;
  /** Offer the one-tap "No known allergies" entry. */
  canRecordNka: boolean;
  /** Offer "Add allergy". */
  canAddAllergy: boolean;
}

/**
 * "No known allergies" and real allergies exclude each other: the one-tap entry is hidden
 * while any active allergy exists, and adding an allergy is disabled while the active
 * "no known allergies" row exists (remove or mark it inactive first).
 */
export function allergyState(items: readonly ListItemRow[]): AllergyState {
  const active = items.filter((i) => i.kind === "allergy" && i.status === "active");
  const activeNka = active.find((i) => isNoKnownAllergies(i)) ?? null;
  const realActive = active.filter((i) => !isNoKnownAllergies(i));
  return {
    realActive,
    activeNka,
    canRecordNka: realActive.length === 0 && !activeNka,
    canAddAllergy: !activeNka,
  };
}

/** The reserved "no known allergies" row as a create input. */
export function noKnownAllergiesInput(id?: string): ListItemInput {
  return {
    ...(id ? { id } : {}),
    kind: "allergy",
    text: NO_KNOWN_ALLERGIES.text,
    codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
    code: NO_KNOWN_ALLERGIES.code,
    codeDisplay: NO_KNOWN_ALLERGIES.codeDisplay,
    status: "active",
  };
}

/** A picked code from the ICD-10 search. */
export interface PickedCode {
  code: string;
  description: string;
}

/** What the add/edit form holds. Strings stay "" while empty. */
export interface ListItemDraft {
  text: string;
  code: PickedCode | null;
  startDate: string;
  endDate: string;
  note: string;
  relation: string;
  reaction: string;
  severity: AllergySeverity | "";
  doseText: string;
  /** Medicines can be added straight to "previous". */
  inactive: boolean;
}

export function emptyDraft(): ListItemDraft {
  return {
    text: "",
    code: null,
    startDate: "",
    endDate: "",
    note: "",
    relation: "",
    reaction: "",
    severity: "",
    doseText: "",
    inactive: false,
  };
}

export function draftFromItem(item: ListItemRow): ListItemDraft {
  const coded =
    item.code && item.codeSystem && isIcd10System(item.codeSystem)
      ? { code: item.code, description: item.codeDisplay ?? item.text }
      : null;
  return {
    text: item.text,
    code: coded,
    startDate: item.startDate ?? "",
    endDate: item.endDate ?? "",
    note: item.note ?? "",
    relation: item.relation ?? "",
    reaction: item.reaction ?? "",
    severity: item.severity ?? "",
    doseText: item.doseText ?? "",
    inactive: item.status === "inactive",
  };
}

export function isIcd10System(system: string | null | undefined): boolean {
  return system === CODE_SYSTEMS.icd10cm || system === CODE_SYSTEMS.icd10;
}

const orNull = (s: string) => (s.trim() === "" ? null : s.trim());

/** Kind-specific fields only; the API rejects them on other kinds. */
function kindFields(kind: ListItemKind, d: ListItemDraft): Partial<ListItemInput> {
  const copy = KIND_COPY[kind];
  // Dates only where the form shows them, so an edit never clears a date it didn't show.
  const out: Partial<ListItemInput> = { note: orNull(d.note) };
  if (copy.startDateLabel) out.startDate = orNull(d.startDate);
  if (copy.endDateLabel) out.endDate = orNull(d.endDate);
  if (kind === "family_history") out.relation = orNull(d.relation);
  if (kind === "allergy") {
    out.reaction = orNull(d.reaction);
    out.severity = d.severity === "" ? null : d.severity;
  }
  if (kind === "medication") out.doseText = orNull(d.doseText);
  return out;
}

function codeFields(kind: ListItemKind, d: ListItemDraft) {
  if (kind !== "problem" || !d.code) {
    return { codeSystem: null, code: null, codeDisplay: null };
  }
  return {
    codeSystem: CODE_SYSTEMS.icd10cm,
    code: d.code.code,
    codeDisplay: d.code.description,
  };
}

export type BuildResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** Turns the add form into a create input, checked with the shared validator. */
export function buildCreateInput(
  kind: ListItemKind,
  draft: ListItemDraft,
  id?: string,
): BuildResult<ListItemInput> {
  // A problem picked from the code list may leave the text empty: use the code's words.
  const text = draft.text.trim() || (kind === "problem" && draft.code ? draft.code.description : "");
  if (!text) return { ok: false, error: `Enter the ${KIND_COPY[kind].noun}.` };
  const input: ListItemInput = {
    ...(id ? { id } : {}),
    kind,
    text,
    ...codeFields(kind, draft),
    ...kindFields(kind, draft),
    status: kind === "medication" && draft.inactive ? "inactive" : "active",
  };
  const checked = validateCreateListItems({ items: [input] });
  if (!checked.ok) return { ok: false, error: checked.errors.join("; ") };
  return { ok: true, value: input };
}

type Comparable = string | null | undefined;
const same = (a: Comparable, b: Comparable) => (a ?? null) === (b ?? null);

/** Only the fields the edit changed. `null` value means nothing changed. */
export function buildUpdate(
  item: ListItemRow,
  draft: ListItemDraft,
): BuildResult<UpdateListItemRequest | null> {
  const text = draft.text.trim() || (item.kind === "problem" && draft.code ? draft.code.description : "");
  if (!text) return { ok: false, error: `Enter the ${KIND_COPY[item.kind].noun}.` };
  const next: Record<string, string | null> = {
    text,
    ...(codeFields(item.kind, draft) as Record<string, string | null>),
    ...(kindFields(item.kind, draft) as Record<string, string | null>),
  };
  // Codes we don't edit here (imported SNOMED, the reserved allergy code) stay as they are.
  if (item.kind !== "problem" || (item.code && !isIcd10System(item.codeSystem))) {
    delete next.codeSystem;
    delete next.code;
    delete next.codeDisplay;
  }
  const patch: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(next)) {
    if (!same((item as unknown as Record<string, Comparable>)[key], value)) patch[key] = value;
  }
  // The API wants code and system together.
  if ("code" in patch || "codeSystem" in patch || "codeDisplay" in patch) {
    patch.codeSystem = next.codeSystem ?? null;
    patch.code = next.code ?? null;
    patch.codeDisplay = next.codeDisplay ?? null;
  }
  if (Object.keys(patch).length === 0) return { ok: true, value: null };
  const checked = validateUpdateListItem(patch, item.kind);
  if (!checked.ok) return { ok: false, error: checked.errors.join("; ") };
  return { ok: true, value: checked.value };
}

/** Status change for "mark inactive / active". Stopping a medicine fills today's date if empty. */
export function statusChange(item: ListItemRow, today: string): UpdateListItemRequest {
  // Made active again: clear the resolved / stopped date.
  if (item.status === "inactive") return { status: "active", endDate: null };
  const patch: UpdateListItemRequest = { status: "inactive" };
  if (KIND_COPY[item.kind].endDateLabel && !item.endDate) patch.endDate = today;
  return patch;
}

/** Local date as YYYY-MM-DD. */
export function todayISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** The secondary line under a row's text. */
export function detailLine(item: ListItemRow): string {
  const parts: string[] = [];
  const copy = KIND_COPY[item.kind];
  if (item.kind === "family_history" && item.relation) parts.push(item.relation);
  if (item.kind === "allergy") {
    if (item.reaction) parts.push(item.reaction);
    if (item.severity) parts.push(SEVERITY_LABELS[item.severity] ?? item.severity);
  }
  if (item.kind === "medication" && item.doseText) parts.push(item.doseText);
  if (copy.startDateLabel && item.startDate) parts.push(`${copy.startDateLabel} ${item.startDate}`);
  if (copy.endDateLabel && item.endDate) parts.push(`${copy.endDateLabel} ${item.endDate}`);
  return parts.join(" · ");
}

/** A code to show beside the text (ICD-10 or an imported code), never the reserved allergy code. */
export function displayCode(item: ListItemRow): string | null {
  if (!item.code || isNoKnownAllergies(item)) return null;
  return item.code;
}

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
