// apps/mobile/src/utils/anesthesia/unsent.ts
// Anesthesia changes the server refused for good, kept on the phone (the local-only table
// `anesthesia_unsent`). Pure: the statements are run by services/anesthesiaCases.ts and by the
// upload connector.
//
// Why a table of its own: after an upload PowerSync puts the server's state back on the phone.
// A row the server never stored would vanish from its synced table then, and a change it never
// took would be undone. Holding the refused change here keeps what was charted, so the case can
// show it as "Not on the server" and it can be sent again later (contract, "Uploads").
//
// The phone holds, never drops: a change leaves this table only by being sent again.
import { ANESTHESIA_TABLES, SERVER_ENTRY_ROUTE_SEGMENTS, toMs } from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { UNSENT_TABLE, json, text, type Row, type Statement } from './rows';

/** What the upload connector hands over when the server refuses a change. */
export interface RefusedChange {
  table: string;
  rowId: string;
  caseId: string | null;
  patientId: string | null;
  op: 'PUT' | 'PATCH';
  data: Record<string, unknown>;
  code: string;
  message: string;
  status: number;
}

export interface UnsentChange {
  /** The id of the row in `anesthesia_unsent`. */
  id: string;
  table: string;
  rowId: string;
  caseId: string | null;
  patientId: string | null;
  op: 'PUT' | 'PATCH';
  /** The row's columns (PUT) or the changed columns (PATCH). */
  data: Row;
  code: string;
  message: string;
  refusedAt: string;
}

export const FEATURE_OFF = 'feature_off';
export const CASE_SIGNED = 'case_signed';

export const UNSENT_FOR_CASE_SQL = `SELECT * FROM ${UNSENT_TABLE} WHERE case_id = ?`;
export const UNSENT_CASES_SQL = `SELECT * FROM ${UNSENT_TABLE} WHERE table_name = '${ANESTHESIA_TABLES.CASES}' AND op = 'PUT'`;
export const UNSENT_ALL_SQL = `SELECT * FROM ${UNSENT_TABLE}`;

/** The tables a held change may belong to, parents first: the order it is sent again in. */
const SEND_ORDER: readonly string[] = [ANESTHESIA_TABLES.CASES, ...Object.values(SERVER_ENTRY_ROUTE_SEGMENTS)];

const COLUMN = /^[a-z][a-z0-9_]*$/;

/**
 * One held change per row and kind of change: the same refusal again replaces the earlier copy
 * instead of piling up.
 */
export function unsentId(change: Pick<RefusedChange, 'table' | 'rowId' | 'op' | 'data'>): string {
  if (change.op === 'PUT') return `${change.table}:${change.rowId}`;
  const columns = Object.keys(change.data).filter((c) => c !== 'device_id').sort();
  return `${change.table}:${change.rowId}:${columns.join('+')}`;
}

/** Keeps a refused change: its earlier copy goes, the new one is written. */
export function holdStatements(change: RefusedChange, nowIso: string): Statement[] {
  const id = unsentId(change);
  return [
    { sql: `DELETE FROM ${UNSENT_TABLE} WHERE id = ?`, params: [id] },
    {
      sql: `INSERT INTO ${UNSENT_TABLE} (id, table_name, row_id, case_id, patient_id, op, data, code, message, http_status, refused_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        id,
        change.table,
        change.rowId,
        change.caseId,
        change.patientId,
        change.op,
        JSON.stringify(change.data),
        change.code,
        change.message,
        change.status,
        nowIso,
      ],
    },
  ];
}

export function unsentFromRows(rows: readonly Row[] | undefined): UnsentChange[] {
  const out: UnsentChange[] = [];
  for (const row of rows ?? []) {
    const id = text(row.id);
    const table = text(row.table_name);
    const rowId = text(row.row_id);
    if (!id || !table || !rowId || !SEND_ORDER.includes(table)) continue;
    out.push({
      id,
      table,
      rowId,
      caseId: text(row.case_id),
      patientId: text(row.patient_id),
      op: row.op === 'PATCH' ? 'PATCH' : 'PUT',
      data: json<Row>(row.data, {}),
      code: text(row.code) ?? 'refused',
      message: text(row.message) ?? '',
      refusedAt: text(row.refused_at) ?? '',
    });
  }
  return out;
}

/**
 * A synced table's rows with the held new rows of that table added back, so a screen reads
 * them like any other row. A held row the synced table still has is not added twice.
 */
export function withUnsentRows(rows: readonly Row[] | undefined, unsent: readonly UnsentChange[], table: string): Row[] {
  const out = [...(rows ?? [])];
  const have = new Set(out.map((r) => r.id));
  const added = new Map<string, number>();
  for (const u of unsent) {
    if (u.table !== table || u.op !== 'PUT' || have.has(u.rowId)) continue;
    added.set(u.rowId, out.length);
    out.push({ ...u.data, id: u.rowId });
    have.add(u.rowId);
  }
  // A held change of a held new row (it was struck before the phone knew the row was refused)
  // shows on that row. A held change of a row the server has does not: the server refused it.
  for (const u of sendOrder(unsent)) {
    const at = u.op === 'PATCH' && u.table === table ? added.get(u.rowId) : undefined;
    if (at !== undefined) out[at] = { ...out[at], ...u.data, id: u.rowId };
  }
  return out;
}

/**
 * A change to a row that is itself held (the server never stored it): the held copy takes the
 * change, so it goes along when the row is sent again. Nothing is queued for upload.
 */
export function patchHeldStatement(held: Pick<UnsentChange, 'id' | 'data'>, columns: Row): Statement {
  return {
    sql: `UPDATE ${UNSENT_TABLE} SET data = ? WHERE id = ?`,
    params: [JSON.stringify({ ...held.data, ...columns }), held.id],
  };
}

/** Row id → the held new row, for the "Not on the server" mark. */
export function unsentRowIds(unsent: readonly UnsentChange[]): Map<string, UnsentChange> {
  const out = new Map<string, UnsentChange>();
  for (const u of unsent) if (u.op === 'PUT') out.set(u.rowId, u);
  return out;
}

/** The mark on a row or a notice: the brief's two wordings. */
export function unsentMark(code: string): string {
  return code === FEATURE_OFF ? t('Not on the server') : t('Not saved on the server');
}

export const FEATURE_OFF_NOTICE =
  'Your organization switched the anesthesia record off. What you chart now stays on this phone, marked "Not on the server". Once an admin switches it on again, tap Send again.';

/** What kind of change was refused, in a few plain words. */
export function unsentWhat(u: Pick<UnsentChange, 'table' | 'op' | 'data'>): string {
  if (u.table === ANESTHESIA_TABLES.CASES) {
    if (u.op === 'PUT') return t('This case');
    if (u.data.status === 'signed') return t('The signature');
    if ('charting_since' in u.data) return t('The change of who is charting');
    if ('skipped_steps' in u.data) return t('A skipped step');
    return t('A change to the case');
  }
  if (u.table === ANESTHESIA_TABLES.STAFF) return u.op === 'PUT' ? t('A person on the case') : t('A change to who is on the case');
  return u.op === 'PUT' ? t('An entry') : t('A strike');
}

/** Why, in the server's own sentence when it gave one. */
export function unsentWhy(u: Pick<UnsentChange, 'code' | 'message'>): string {
  if (u.code === FEATURE_OFF) return t('The anesthesia record is switched off for your organization.');
  // The server's own sentence is shown as it was sent.
  if (u.message.trim() !== '') return u.message.trim();
  if (u.code === 'not_found') return t('The server does not have this case or patient.');
  return t('The server did not accept it.');
}

/** One line per held change: "An entry: This record is signed. A new entry must be marked as an addendum." */
export function unsentLine(u: UnsentChange): string {
  return `${unsentWhat(u)}: ${unsentWhy(u)}`;
}

/** Can sending it again ever work? A switched-off feature can be switched on; a 409 never clears. */
export function canSendAgain(u: Pick<UnsentChange, 'code'>): boolean {
  return u.code === FEATURE_OFF || u.code === 'not_found';
}

/**
 * A new entry refused because the case was signed on another phone can go as a late entry: the
 * same entry, marked as entered after the signature.
 */
export function canSendAsLateEntry(u: Pick<UnsentChange, 'code' | 'op' | 'table'>): boolean {
  return u.code === CASE_SIGNED && u.op === 'PUT' && u.table !== ANESTHESIA_TABLES.CASES && u.table !== ANESTHESIA_TABLES.STAFF;
}

/** Held changes in the order to send them again: parents first, new rows before changes. */
export function sendOrder(unsent: readonly UnsentChange[]): UnsentChange[] {
  return unsent
    .map((u, i) => ({ u, i, t: SEND_ORDER.indexOf(u.table), o: u.op === 'PUT' ? 0 : 1, at: toMs(u.refusedAt) ?? 0 }))
    .sort((a, b) => a.t - b.t || a.o - b.o || a.at - b.at || a.i - b.i)
    .map((x) => x.u);
}

export interface SendAgainStep {
  unsent: UnsentChange;
  /**
   * Finds out whether the synced table has the row. A new row is written only when it is not
   * there (and released either way); a change is written only when its row is there, and stays
   * held otherwise.
   */
  exists: Statement;
  /** The write that puts the change back into its synced table, which queues it for upload. */
  write: Statement;
  /** Takes the change out of the held table once it is back in its own. */
  release: Statement;
}

function columnsOf(data: Row, skip: readonly string[]): string[] {
  return Object.keys(data).filter((c) => COLUMN.test(c) && c !== 'id' && !skip.includes(c));
}

/**
 * How to send one held change again: write it back into its synced table (PowerSync then
 * queues and uploads it like any local write) and release it from the held table. Null when
 * the change can't be written (nothing to write, or a table this app doesn't upload).
 *
 * `asLateEntry` marks a new entry as entered after the signature.
 */
export function sendAgainStep(unsent: UnsentChange, options: { asLateEntry?: boolean } = {}): SendAgainStep | null {
  if (!SEND_ORDER.includes(unsent.table)) return null;
  const release: Statement = { sql: `DELETE FROM ${UNSENT_TABLE} WHERE id = ?`, params: [unsent.id] };
  const exists: Statement = { sql: `SELECT id FROM ${unsent.table} WHERE id = ? LIMIT 1`, params: [unsent.rowId] };
  if (unsent.op === 'PUT') {
    const data: Row = options.asLateEntry ? { ...unsent.data, addendum: 1 } : unsent.data;
    // The server's columns are not the phone's to send.
    const columns = columnsOf(data, ['received_at', 'uploaded_by_id', 'struck_by_id', 'updated_at']);
    if (columns.length === 0) return null;
    return {
      unsent,
      exists,
      write: {
        sql: `INSERT INTO ${unsent.table} (id, ${columns.join(', ')}) VALUES (?, ${columns.map(() => '?').join(', ')})`,
        params: [unsent.rowId, ...columns.map((c) => data[c] ?? null)],
      },
      release,
    };
  }
  // `device_id` in a held change of a case is the phone that sent it, not a column to change.
  const columns = columnsOf(unsent.data, unsent.table === ANESTHESIA_TABLES.CASES ? ['device_id'] : []);
  if (columns.length === 0) return null;
  return {
    unsent,
    exists,
    write: {
      sql: `UPDATE ${unsent.table} SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
      params: [...columns.map((c) => unsent.data[c] ?? null), unsent.rowId],
    },
    release,
  };
}
