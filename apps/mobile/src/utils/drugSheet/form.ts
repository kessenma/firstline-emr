// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/mobile/src/utils/drugSheet/form.ts
// The form of one row of a mission's drugs sheet on the phone, and what a save writes on this
// phone (docs/features/anesthesia/drugs-on-a-mission, phase DR3; D11). Pure. The rules are the
// web form's (apps/web/components/anesthesia-drugs/MissionDrugSheetPage.tsx), in the same
// order; the checks and their sentences come from @firstline/shared/anesthesia.
//
// A save changes only the parts of the row the person changed (on site, needed, the rest),
// each whole. For each it notes beside the row what the person last saw of that part, the unit
// they saw beside a number and when they typed, so the upload can send the part as the web
// does. A part changed twice before it is sent keeps what was seen the first time and the time
// of the last typing: it is sent once, with the last value.
//
// Nothing here works anything out of what was typed: a number is read by its digits
// (`readSheetNumber`) and kept exactly, or refused. No unit is converted.
import {
  DRUG_SHEET_TABLE,
  SHEET_NEEDED_NUMBER_MESSAGE,
  SHEET_NUMBER_MESSAGE,
  SHEET_NUMBER_NEEDS_UNIT_MESSAGE,
  SHEET_ON_SITE_NUMBER_MESSAGE,
  SHEET_PARTS,
  partValuesOf,
  readSheetNumber,
  samePartValues,
  type DrugSheetRow,
  type OnSite,
  type SheetPart,
  type SheetPartValues,
} from '@firstline/shared/anesthesia';
import { SHEET_SAID_TABLE, SHEET_TYPED_TABLE, typedId, type Statement, type TypedPart } from './rows';

/** The form of one stored row. Fields hold text as typed. */
export interface SheetDraft {
  rowId: string;
  /** The row's one count unit, as typed. Both numbers are in it. */
  amountUnit: string;
  onSite: OnSite;
  amount: string;
  amountNote: string;
  needed: boolean;
  neededAmount: string;
  neededNote: string;
  note: string;
}

/** A stored number as the field shows it: its own digits. */
const numberText = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
const orNull = (text: string) => (text.trim() === '' ? null : text.trim());

export function draftOf(row: DrugSheetRow): SheetDraft {
  return {
    rowId: row.id,
    amountUnit: row.amountUnit ?? '',
    onSite: row.onSite,
    amount: numberText(row.amount),
    amountNote: row.amountNote ?? '',
    needed: row.needed,
    neededAmount: numberText(row.neededAmount),
    neededNote: row.neededNote ?? '',
    note: row.note ?? '',
  };
}

/** What the form cannot save yet, in the server's own sentences (English). Empty when it can. */
export function draftProblems(draft: SheetDraft): string[] {
  const problems: string[] = [];
  const amount = readSheetNumber(draft.amount);
  const neededAmount = readSheetNumber(draft.neededAmount);
  if (amount === undefined || neededAmount === undefined) problems.push(SHEET_NUMBER_MESSAGE);
  if ((amount || neededAmount) && draft.amountUnit.trim() === '') problems.push(SHEET_NUMBER_NEEDS_UNIT_MESSAGE);
  if (amount && draft.onSite !== 'yes') problems.push(SHEET_ON_SITE_NUMBER_MESSAGE);
  if (neededAmount && !draft.needed) problems.push(SHEET_NEEDED_NUMBER_MESSAGE);
  return problems;
}

/** The three things the form asks before it takes a typed number away. */
export type DraftQuestion = 'unit' | 'on_site' | 'needed';

/**
 * The form after one change by the person. Where a change would take a typed number away, the
 * person is asked first (`ask`, by the question's name); a "no" leaves the form as it was (null).
 */
export function draftAfter(draft: SheetDraft, patch: Partial<SheetDraft>, ask: (question: DraftQuestion) => boolean): SheetDraft | null {
  const next = { ...draft, ...patch };
  const numbered = draft.amount.trim() !== '' || draft.neededAmount.trim() !== '';
  // Another unit on a row that has a unit and numbers: both numbers were counted in the old unit.
  // A first unit on a row without one clears nothing: a number typed before its unit stays.
  if (patch.amountUnit !== undefined && draft.amountUnit.trim() !== '' && patch.amountUnit.trim() !== draft.amountUnit.trim() && numbered) {
    if (!ask('unit')) return null;
    next.amount = '';
    next.neededAmount = '';
  }
  // On site away from Yes while it has a number: the number goes with Yes only.
  if (patch.onSite !== undefined && patch.onSite !== 'yes' && draft.amount.trim() !== '') {
    if (!ask('on_site')) return null;
    next.amount = '';
  }
  // A needed number is typed for a drug that is needed: the tick goes on, where the person sees it.
  if (patch.neededAmount !== undefined && patch.neededAmount.trim() !== '') next.needed = true;
  // Taking the tick off a row with a needed number: the number goes with the tick.
  if (patch.needed === false && draft.neededAmount.trim() !== '') {
    if (!ask('needed')) return null;
    next.neededAmount = '';
  }
  return next;
}

/** The question a change would ask, or null when it asks none. */
export function questionOf(draft: SheetDraft, patch: Partial<SheetDraft>): DraftQuestion | null {
  let asked: DraftQuestion | null = null;
  draftAfter(draft, patch, (question) => {
    asked = asked ?? question;
    return true;
  });
  return asked;
}

/** The three parts as the form holds them. A number is the digits that were typed. */
export function partsOfDraft(draft: SheetDraft): SheetPartValues {
  return {
    on_site: { onSite: draft.onSite, amount: readSheetNumber(draft.amount) ?? null, amountNote: orNull(draft.amountNote) },
    needed: { needed: draft.needed, neededAmount: readSheetNumber(draft.neededAmount) ?? null, neededNote: orNull(draft.neededNote) },
    row: { amountUnit: orNull(draft.amountUnit), note: orNull(draft.note) },
  };
}

/** The parts of the form that differ from the row it was opened on. */
export function changedParts(draft: SheetDraft, row: DrugSheetRow): SheetPart[] {
  const parts = partsOfDraft(draft);
  return SHEET_PARTS.filter((part) => !samePartValues(part, parts[part], row));
}

const COLUMNS: Record<SheetPart, (values: SheetPartValues, by: string, typedAt: string) => [string, unknown][]> = {
  on_site: (v, by, typedAt) => [
    ['on_site', v.on_site.onSite],
    ['amount', v.on_site.amount],
    ['amount_note', v.on_site.amountNote],
    ['on_site_by_name', by],
    ['on_site_at', typedAt],
  ],
  needed: (v, by, typedAt) => [
    ['needed', v.needed.needed ? 1 : 0],
    ['needed_amount', v.needed.neededAmount],
    ['needed_note', v.needed.neededNote],
    ['needed_by_name', by],
    ['needed_at', typedAt],
  ],
  row: (v) => [
    ['amount_unit', v.row.amountUnit],
    ['note', v.row.note],
  ],
};

/**
 * What a save writes on this phone, or nothing when no part changed: the row as the person
 * left it, one note per changed part for the upload, and any earlier answer of the server
 * about that part is put away. `pending` are the row's parts this phone has not sent yet.
 */
export function saveStatements(input: {
  row: DrugSheetRow;
  draft: SheetDraft;
  typedAt: string;
  by: { id: string | null; name: string };
  pending: readonly TypedPart[];
}): Statement[] {
  const { row, draft, typedAt, by } = input;
  const changed = changedParts(draft, row);
  if (changed.length === 0) return [];
  const values = partsOfDraft(draft);
  const columns: [string, unknown][] = [
    ...changed.flatMap((part) => COLUMNS[part](values, by.name, typedAt)),
    ['updated_by_id', by.id],
    ['updated_by_name', by.name],
    ['updated_at', typedAt],
  ];
  const out: Statement[] = [
    { sql: `UPDATE ${DRUG_SHEET_TABLE} SET ${columns.map(([name]) => `${name} = ?`).join(', ')} WHERE id = ?`, params: [...columns.map(([, value]) => value), row.id] },
  ];
  for (const part of changed) {
    const id = typedId(row.id, part);
    // A number goes with the unit the person saw beside it: the one in the form.
    const unit = part === 'row' ? null : values.row.amountUnit;
    if (input.pending.some((p) => p.id === id)) {
      out.push({ sql: `UPDATE ${SHEET_TYPED_TABLE} SET unit = ?, typed_at = ? WHERE id = ?`, params: [unit, typedAt, id] });
    } else {
      out.push({
        sql: `INSERT INTO ${SHEET_TYPED_TABLE} (id, row_id, scope_key, part, seen, unit, typed_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [id, row.id, row.scopeKey, part, JSON.stringify(partValuesOf(row, part)), unit, typedAt],
      });
    }
    out.push({ sql: `DELETE FROM ${SHEET_SAID_TABLE} WHERE row_id = ? AND part = ?`, params: [row.id, part] });
  }
  return out;
}
