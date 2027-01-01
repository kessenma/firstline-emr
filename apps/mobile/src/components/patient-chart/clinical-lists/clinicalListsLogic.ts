// apps/mobile/src/components/patient-chart/clinical-lists/clinicalListsLogic.ts
// Pure rules for the phone's clinical lists (problems, surgeries, family history, allergies,
// medicines): synced rows → items, every local write checked with the shared validators first,
// and the SQL each write runs against the local PowerSync table. No React, no database:
// tested in __tests__/clinicalListsLogic.test.ts.
//
// Writes are local PowerSync writes (offline-first). The upload connector turns them into
// POST / PATCH calls on /api/patient/{id}/list-items. Rows are never deleted on the phone:
// "remove" sets status = entered_in_error, and the sync rule then drops the row from devices.
import { digitsOnly } from '../../../utils/numberTyping';
import {
  CHART_LIST_KINDS,
  KIND_COPY,
  allergyState,
  buildCreateInput,
  buildUpdate,
  groupForKind,
  isListItemSyncRow,
  isIcd10System,
  isNoKnownAllergies,
  listItemFromSyncRow,
  noKnownAllergiesInput,
  statusChange,
  syncColumnsFromUpdate,
  syncRowFromInput,
  validateCreateListItems,
  validateUpdateListItem,
  type ListItemDraft,
  type ListItemInput,
  type ListItemKind,
  type ListItemRow,
  type ListItemSyncColumn,
  type ListItemSyncRow,
  type UpdateListItemRequest,
} from '@firstline/shared/clinical';
import { CHART_LIST, shown } from '../../../i18n/words';
import { t } from '@firstline/shared/i18n';

export const LIST_ITEMS_TABLE = 'patient_list_items';

/** Local rows → items: unknown kinds and removed rows are dropped, creation order kept. */
export function itemsFromSyncRows(rows: readonly Record<string, unknown>[] | undefined): ListItemRow[] {
  if (!rows) return [];
  return rows
    .filter((r) => isListItemSyncRow(r as { id?: unknown; kind?: unknown }))
    .map((r) => listItemFromSyncRow(r as Partial<ListItemSyncRow> & { id: string }))
    .filter((i) => i.status !== 'entered_in_error');
}

/** One SQL statement against the local table. */
export interface LocalStatement {
  sql: string;
  params: (string | null)[];
}

export type WritePlan =
  | { ok: true; statement: LocalStatement }
  | { ok: true; statement: null }
  | { ok: false; error: string };

export function insertStatement(row: ListItemSyncRow): LocalStatement {
  const columns = Object.keys(row) as (keyof ListItemSyncRow)[];
  return {
    sql: `INSERT INTO ${LIST_ITEMS_TABLE} (${columns.join(', ')}) VALUES (${columns
      .map(() => '?')
      .join(', ')})`,
    params: columns.map((c) => row[c]),
  };
}

export function updateStatement(
  id: string,
  columns: Partial<Record<ListItemSyncColumn, string | null>>,
): LocalStatement {
  const names = Object.keys(columns) as ListItemSyncColumn[];
  return {
    sql: `UPDATE ${LIST_ITEMS_TABLE} SET ${names.map((n) => `${n} = ?`).join(', ')} WHERE id = ?`,
    params: [...names.map((n) => columns[n] ?? null), id],
  };
}

function nkaBlocksAdd(kind: ListItemKind, items: readonly ListItemRow[]): string | null {
  if (kind !== 'allergy') return null;
  return allergyState(items).canAddAllergy
    ? null
    : t('Recorded as no known allergies. Remove that entry or mark it inactive to add an allergy.');
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Digits typed into a date field → `YYYY-MM-DD` as far as typed (Arabic-Indic digits too). */
export function formatDateTyping(input: string): string {
  const digits = digitsOnly(input).slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

function isRealDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * A readable message for a half-typed or impossible date in a field the form shows, before the
 * shared validator turns it into "startDate must be a date (YYYY-MM-DD)".
 */
export function draftDateError(kind: ListItemKind, draft: ListItemDraft): string | null {
  const copy = KIND_COPY[kind];
  const checks: [string | null, string][] = [
    [copy.startDateLabel, draft.startDate.trim()],
    [copy.endDateLabel, draft.endDate.trim()],
  ];
  for (const [label, value] of checks) {
    if (label && value !== '' && !isRealDate(value)) {
      return t('{label}: enter the date as YYYY-MM-DD, or leave it empty.', { label: shown(label, CHART_LIST) });
    }
  }
  return null;
}

/** Add from the form: the shared create rules plus the "no known allergies" rule. */
export function planCreate(
  kind: ListItemKind,
  draft: ListItemDraft,
  items: readonly ListItemRow[],
  patientId: string,
  nowIso: string,
  newId?: () => string,
): WritePlan {
  const blocked = nkaBlocksAdd(kind, items);
  if (blocked) return { ok: false, error: blocked };
  const dateError = draftDateError(kind, draft);
  if (dateError) return { ok: false, error: dateError };
  const built = buildCreateInput(kind, draft);
  if (!built.ok) return built;
  return { ok: true, statement: insertStatement(syncRowFromInput(built.value, patientId, nowIso, newId)) };
}

/** The one-tap "No known allergies" row, only while no allergy is active. */
export function planNoKnownAllergies(
  items: readonly ListItemRow[],
  patientId: string,
  nowIso: string,
  newId?: () => string,
): WritePlan {
  if (!allergyState(items).canRecordNka) {
    return { ok: false, error: t('An allergy is already recorded as active.') };
  }
  const input: ListItemInput = noKnownAllergiesInput();
  const checked = validateCreateListItems({ items: [input] });
  if (!checked.ok) return { ok: false, error: checked.errors.join('; ') };
  return { ok: true, statement: insertStatement(syncRowFromInput(input, patientId, nowIso, newId)) };
}

function planPatch(item: ListItemRow, patch: UpdateListItemRequest, nowIso: string): WritePlan {
  const checked = validateUpdateListItem(patch, item.kind);
  if (!checked.ok) return { ok: false, error: checked.errors.join('; ') };
  return { ok: true, statement: updateStatement(item.id, syncColumnsFromUpdate(checked.value, nowIso)) };
}

/**
 * Edit from the form: only the changed columns are written (so a code the phone doesn't edit,
 * such as an imported one, stays as it is). `statement: null` means nothing changed.
 */
export function planEdit(item: ListItemRow, draft: ListItemDraft, nowIso: string): WritePlan {
  const dateError = draftDateError(item.kind, draft);
  if (dateError) return { ok: false, error: dateError };
  const built = buildUpdate(item, draft);
  if (!built.ok) return built;
  if (!built.value) return { ok: true, statement: null };
  return planPatch(item, built.value, nowIso);
}

/** Mark inactive / active. Stopping a medicine (or resolving a problem) fills today's end date. */
export function planToggleActive(
  item: ListItemRow,
  items: readonly ListItemRow[],
  today: string,
  nowIso: string,
): WritePlan {
  if (!canToggleActive(item, items)) {
    return { ok: false, error: t('Remove or mark the active allergies inactive first.') };
  }
  return planPatch(item, statusChange(item, today), nowIso);
}

/** Remove = entered in error (never a DELETE). */
export function planRemove(item: ListItemRow, nowIso: string): WritePlan {
  return planPatch(item, { status: 'entered_in_error' }, nowIso);
}

/** "No known allergies" can't come back while a real allergy is active (web rule). */
export function canToggleActive(item: ListItemRow, items: readonly ListItemRow[]): boolean {
  if (item.kind !== 'allergy' || item.status !== 'inactive' || !isNoKnownAllergies(item)) return true;
  return allergyState(items).realActive.length === 0;
}

/** The "no known allergies" row has nothing to edit. */
export function canEdit(item: ListItemRow): boolean {
  return !isNoKnownAllergies(item);
}

/**
 * Pick (or remove, with null) a problem's ICD-10 code in the form. Like the web form: the text
 * follows the code while it is empty or still the previous code's title; text the clinician
 * typed stays.
 */
export function draftWithCode(
  draft: ListItemDraft,
  picked: { code: string; display: string } | null,
): ListItemDraft {
  const text = draft.text.trim();
  const textFromCode = text === '' || (draft.code !== null && text === draft.code.description);
  const code = picked ? { code: picked.code, description: picked.display } : null;
  return { ...draft, code, text: textFromCode ? code?.description ?? '' : draft.text };
}

/** Codes the phone can change: ICD-10 codes on problems (others are shown and kept). */
export function canPickCode(kind: ListItemKind, item: ListItemRow | null): boolean {
  if (kind !== 'problem') return false;
  return !item || !item.code || isIcd10System(item.codeSystem);
}

export interface KindCount {
  kind: ListItemKind;
  title: string;
  active: number;
  inactive: number;
}

export interface ClinicalListsSummary {
  /** Active allergy names (without the "no known allergies" row), in creation order. */
  activeAllergies: string[];
  noKnownAllergies: boolean;
  /** True when no allergy answer is recorded at all. */
  allergiesUnrecorded: boolean;
  counts: KindCount[];
  /** Active rows across all five lists. */
  totalActive: number;
}

/** Dashboard card: active allergies first, then counts per kind in the chart's order. */
export function summarizeClinicalLists(items: readonly ListItemRow[]): ClinicalListsSummary {
  const allergies = allergyState(items);
  const counts = CHART_LIST_KINDS.map((kind) => {
    const { active, inactive } = groupForKind(items, kind);
    return { kind, title: KIND_COPY[kind].title, active: active.length, inactive: inactive.length };
  });
  const realActive = groupForKind(items, 'allergy').active.filter((i) => !isNoKnownAllergies(i));
  return {
    activeAllergies: realActive.map((i) => i.text),
    noKnownAllergies: allergies.activeNka !== null,
    allergiesUnrecorded: realActive.length === 0 && allergies.activeNka === null,
    counts,
    totalActive: counts.reduce((n, c) => n + c.active, 0),
  };
}

/** "Problems 2 · Surgeries 1 · Medicines 3": kinds with active rows, allergies excluded. */
export function countsLine(summary: ClinicalListsSummary): string {
  return summary.counts
    .filter((c) => c.kind !== 'allergy' && c.active > 0)
    .map((c) => `${c.title} ${c.active}`)
    .join(' · ');
}
