// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/mobile/src/utils/drugSheet/answers.ts
// What this phone keeps of the server's answers about a mission's drugs sheet
// (docs/features/anesthesia/drugs-on-a-mission, phase DR3; D11). Pure: the statements are run
// by the upload (services/powersync/drugSheetUpload.ts) and by services/drugSheet.ts.
//
// The SERVER decides what is stored: which of two changes to the same part stands (the one
// typed last), whether a number's unit still is the row's, and whether this account may keep
// the sheet at all. The phone copies none of those rules. It keeps what the server said:
//   - a refusal, with the server's own sentence and what was typed;
//   - a number typed in a unit the row no longer has, with the unit now and what was typed;
//   - the day's lines where two people changed the same part, as the server lists them.
// Nothing is added, compared or converted here: values are kept as they were typed and sent.
import { partValuesOf, type DrugSheetRowView, type SheetPart } from '@firstline/shared/anesthesia';
import { SHEET_SAID_TABLE, SHEET_TYPED_TABLE, clashesId, type Statement, type TypedPart } from './rows';

/** One part as it was sent: the note it came from and the values that went. */
export interface SentPart {
  typed: TypedPart;
  values: Record<string, unknown>;
}

/** The row a save was for, and the parts it carried. */
export interface SentSave {
  rowId: string;
  scopeKey: string;
  sent: readonly SentPart[];
}

export type SheetAnswer =
  /** 2xx: the server's answer as it came. */
  | { kind: 'answered'; response: unknown }
  /** The server refused the change for good: its status and its own sentence. */
  | { kind: 'refused'; status: number; message: string };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const saidInsert = (id: string, save: SentSave, part: SheetPart | null, kind: string, typed: unknown, answer: unknown, nowIso: string): Statement[] => [
  { sql: `DELETE FROM ${SHEET_SAID_TABLE} WHERE id = ?`, params: [id] },
  {
    sql: `INSERT INTO ${SHEET_SAID_TABLE} (id, row_id, scope_key, part, kind, typed, answer, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [id, save.rowId, save.scopeKey, part, kind, typed === null ? null : JSON.stringify(typed), JSON.stringify(answer), nowIso],
  },
];

const typedOf = (part: SentPart) => ({ values: part.values, unit: part.typed.unit, typedAt: part.typed.typedAt });

/** The day's clash lines of one row, as the server sent them: kept, or cleared when it sent none. */
function clashStatementsOfRow(save: SentSave, lines: unknown, nowIso: string): Statement[] {
  const id = clashesId(save.rowId);
  if (!Array.isArray(lines) || lines.length === 0) return [{ sql: `DELETE FROM ${SHEET_SAID_TABLE} WHERE id = ?`, params: [id] }];
  return saidInsert(id, save, null, 'clashes', null, lines, nowIso);
}

/**
 * What the phone writes once the server answered a save. The notes of the parts that were sent
 * are removed (a part typed again meanwhile keeps its note, and now has seen what the server
 * holds). A refused part and a number in a unit the row no longer has are kept to be shown,
 * with what was typed.
 */
export function answerStatements(save: SentSave, answer: SheetAnswer, nowIso: string): Statement[] {
  const out: Statement[] = [];
  for (const part of save.sent) {
    out.push({ sql: `DELETE FROM ${SHEET_TYPED_TABLE} WHERE id = ? AND typed_at = ?`, params: [part.typed.id, part.typed.typedAt] });
  }
  if (answer.kind === 'refused') {
    for (const part of save.sent) {
      out.push(...saidInsert(part.typed.id, save, part.typed.part, 'refused', typedOf(part), { status: answer.status, message: answer.message }, nowIso));
    }
    return out;
  }
  const response = isObject(answer.response) ? answer.response : {};
  const row = isObject(response.row) ? (response.row as unknown as DrugSheetRowView) : null;
  if (row) {
    for (const part of save.sent) {
      out.push({
        sql: `UPDATE ${SHEET_TYPED_TABLE} SET seen = ? WHERE id = ? AND typed_at <> ?`,
        params: [JSON.stringify(partValuesOf(row, part.typed.part)), part.typed.id, part.typed.typedAt],
      });
    }
  }
  for (const outcome of Array.isArray(response.outcomes) ? response.outcomes : []) {
    if (!isObject(outcome) || outcome.outcome !== 'unit_changed') continue;
    const part = save.sent.find((p) => p.typed.part === outcome.part);
    if (part) out.push(...saidInsert(part.typed.id, save, part.typed.part, 'unit_changed', typedOf(part), { unit: typeof outcome.unit === 'string' ? outcome.unit : null }, nowIso));
  }
  if (row) out.push(...clashStatementsOfRow(save, row.clashes, nowIso));
  return out;
}

/**
 * The day's clash lines of a whole sheet, from the server's answer to a read: the lines this
 * phone held for the sheet are replaced by the ones the server lists now.
 */
export function sheetClashStatements(scopeKey: string, rows: unknown, nowIso: string): Statement[] {
  const out: Statement[] = [{ sql: `DELETE FROM ${SHEET_SAID_TABLE} WHERE scope_key = ? AND kind = 'clashes'`, params: [scopeKey] }];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isObject(row) || typeof row.id !== 'string' || !Array.isArray(row.clashes) || row.clashes.length === 0) continue;
    out.push(...saidInsert(clashesId(row.id), { rowId: row.id, scopeKey, sent: [] }, null, 'clashes', null, row.clashes, nowIso).slice(1));
  }
  return out;
}
