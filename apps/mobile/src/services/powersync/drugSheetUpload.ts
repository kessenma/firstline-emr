// Docs: https://docs.firstline.care/developers/offline-sync/
// apps/mobile/src/services/powersync/drugSheetUpload.ts
// Upload of a keeper's changes to a mission's drugs sheet (docs/features/anesthesia/
// drugs-on-a-mission, phase DR3; D11). The phone changes its own copy of a row of
// `mission_drug_sheet_rows` offline and notes beside it, part by part, what the person last
// saw and when they typed (`drug_sheet_typed`, utils/drugSheet/form.ts). The connector sends
// each changed row as ONE request:
//
//   local UPDATE → PowerSync PATCH → PUT /anesthesia/drug-sheet
//                                    { missionId, rowId, onSite?, needed?, rest? }
//
// A PATCH entry carries only the changed columns, so the parts are read from the local row at
// upload time: its newest values. A row changed twice before it is sent has two entries in the
// queue; the first sends the last values and removes the notes, and the second finds none and
// sends nothing. Each part goes with the time it was typed, the part as the person saw it
// before, and, for a number, the unit they saw beside it, exactly as the web sends it.
//
// The SERVER decides everything (apps/web/lib/anesthesia/drugSheet.ts): who may keep the
// sheet, which of two changes typed to the same part stands, and whether a number's unit is
// still the row's. Its answer is kept as it came (utils/drugSheet/answers.ts). A refusal does
// not leave the phone silently: the server's own sentence and what was typed stay beside the
// row, on the sheet's screen. The phone never adds a row and never removes one.
//
// 2xx: done. No answer, 401, 408, 429 and 5xx: sent again later (UploadRetryError); the route
// answers a part that is already stored as unchanged, so sending again is safe. Any other 4xx:
// refused for good, kept beside the row.
// Logs carry the operation, the row id and the HTTP status only.
import { DRUG_SHEET_TABLE, partValuesOf, type SheetPart } from '@firstline/shared/anesthesia';
import { UploadRetryError } from './uploadRoutes';
import { classifyUploadStatus, serverMessageFromJson } from './uploadOutcome';
import { answerStatements, type SentPart, type SentSave, type SheetAnswer } from '../../utils/drugSheet/answers';
import { sheetRowOf, typedPartsOf, type Row, type Statement } from '../../utils/drugSheet/rows';

export { DRUG_SHEET_TABLE };

/** The route, relative to the server's `/api`. */
export const DRUG_SHEET_UPLOAD_PATH = '/anesthesia/drug-sheet';

/** The body's key for each part of a row. */
const PART_KEYS: Record<SheetPart, 'onSite' | 'needed' | 'rest'> = { on_site: 'onSite', needed: 'needed', row: 'rest' };

export type SheetUploadPlan = { kind: 'request'; body: Record<string, unknown>; save: SentSave } | { kind: 'skip'; reason: string };

/**
 * A CRUD entry for the sheet → the request to send. `localRow` is the row as it is on the
 * phone now; `typedRows` are the notes of its parts that are not sent yet.
 */
export function buildSheetSave(op: string, rowId: string, localRow: Row | null, typedRows: readonly Row[]): SheetUploadPlan {
  if (op !== 'PATCH') return { kind: 'skip', reason: 'the phone adds and removes no row of the sheet' };
  const row = localRow ? sheetRowOf({ ...localRow, id: rowId }) : null;
  if (!row) return { kind: 'skip', reason: 'the row is no longer on the phone' };
  const typed = typedPartsOf(typedRows).filter((p) => p.rowId === rowId);
  if (typed.length === 0) return { kind: 'skip', reason: 'nothing of this row is left to send' };
  const body: Record<string, unknown> = { missionId: row.missionId ?? 'org', rowId, add: null };
  const sent: SentPart[] = [];
  for (const part of typed) {
    const values = partValuesOf(row, part.part) as unknown as Record<string, unknown>;
    body[PART_KEYS[part.part]] = { ...values, ...(part.part === 'row' ? {} : { unit: part.unit }), typedAt: part.typedAt, seen: part.seen };
    sent.push({ typed: part, values });
  }
  return { kind: 'request', body, save: { rowId, scopeKey: row.scopeKey, sent } };
}

export interface SheetUploadDeps {
  fetch: (url: string, init: RequestInit) => Promise<{ status: number; text: () => Promise<string> }>;
  apiUrl: (path: string) => string;
  headers: Record<string, string>;
  loadLocalRow: (rowId: string) => Promise<Row | null>;
  loadTyped: (rowId: string) => Promise<Row[]>;
  /** Runs the statements that keep the server's answer, in one transaction. */
  store: (statements: Statement[]) => Promise<void>;
  now?: () => string;
}

/** The server's sentence for a refusal: what it found wrong with the fields, else its `error`. */
export function sheetRefusalMessage(json: unknown, status: number): string {
  const details = (json as { details?: unknown } | null)?.details;
  const lines = Array.isArray(details) ? details.filter((d): d is string => typeof d === 'string' && d.trim() !== '') : [];
  return lines.length > 0 ? lines.join(' ') : serverMessageFromJson(json, status);
}

/**
 * Sends one row's waiting parts. 'done': the server answered and its answer is kept.
 * 'skipped': nothing to send. 'held': the server refused; its sentence and what was typed are
 * kept beside the row. Throws UploadRetryError when the change must go again later.
 */
export async function uploadSheetChange(change: { op: string; id: string }, deps: SheetUploadDeps): Promise<'done' | 'skipped' | 'held'> {
  const what = `${change.op} ${DRUG_SHEET_TABLE}/${change.id}`;
  const plan = buildSheetSave(change.op, change.id, await deps.loadLocalRow(change.id), await deps.loadTyped(change.id));
  if (plan.kind === 'skip') {
    console.log(`⏭️ ${what}: skipped (${plan.reason})`);
    return 'skipped';
  }
  let res: Awaited<ReturnType<SheetUploadDeps['fetch']>>;
  try {
    res = await deps.fetch(deps.apiUrl(DRUG_SHEET_UPLOAD_PATH), { method: 'PUT', headers: deps.headers, body: JSON.stringify(plan.body) });
  } catch {
    throw new UploadRetryError(`${what}: network error`);
  }
  const kind = classifyUploadStatus(res.status);
  if (kind === 'retry' || kind === 'serverError') throw new UploadRetryError(`${what}: ${res.status}, will retry`, res.status);
  const text = await res.text().catch(() => '');
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON: an error page; nothing of it is shown
  }
  const answer: SheetAnswer = kind === 'done' ? { kind: 'answered', response: json } : { kind: 'refused', status: res.status, message: sheetRefusalMessage(json, res.status) };
  await deps.store(answerStatements(plan.save, answer, (deps.now ?? (() => new Date().toISOString()))()));
  if (kind === 'done') return 'done';
  console.warn(`⚠️ ${what} refused by the server (${res.status}); kept beside the row`);
  return 'held';
}
