// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/mobile/src/utils/drugSheet/rows.ts
// A mission's drugs sheet as the phone holds it (docs/features/anesthesia/drugs-on-a-mission,
// phase DR3): the synced rows of `mission_drug_sheet_rows`, with what this phone typed and has
// not sent yet and what the server said about an earlier change. Pure.
//
// The sheet is what people typed. Nothing in this file adds, subtracts, compares, sorts by or
// converts a stored number: a number is read as it is stored and handed on. Rows come in the
// order the query gives (by name, then strength), as on the web.
//
// Who may keep the sheet is asked of the SHARED rule (`mayKeepDrugSheet`) with the facts this
// phone's own rows give. The answer draws a door, the Change button, and nothing more: the
// server decides when the change is sent, and its refusal is shown as it comes.
import {
  ANESTHESIA_SPECIALTY_NAME,
  DRUG_LIST,
  DRUG_SHEET_TABLE,
  ON_SITE_VALUES,
  SHEET_PARTS,
  mayKeepDrugSheet,
  mayReadDrugSheet,
  missionAnesthesiaSettingsOf,
  readSheetNumber,
  type DrugSheetChange,
  type DrugSheetRow,
  type DrugSheetRowView,
  type SheetKeepers,
  type SheetListState,
  type SheetPart,
  type SheetStanding,
} from '@firstline/shared/anesthesia';
import { syncTimestamp } from '@firstline/shared/clinical';
import { scopeKeyOf } from '@firstline/shared/my-cases';
import { USER_SPECIALTIES_KEY, userSpecialtiesColumn } from '../../db/specialtySql';
import { membershipByUser } from '../missionMembership';
import { markersFromRows, markersOfPerson } from '../myCases/leadMarkers';

export type Row = Record<string, unknown>;

export interface Statement {
  sql: string;
  params: unknown[];
}

// ── The reads ──────────────────────────────────────────────────────────────────────────────

export const SHEET_TYPED_TABLE = 'drug_sheet_typed';
export const SHEET_SAID_TABLE = 'drug_sheet_said';

/** The sheet's rows by name, then strength, as the server lists them. Never by a number. */
export const SHEET_ROWS_SQL = `SELECT * FROM ${DRUG_SHEET_TABLE} WHERE scope_key = ? ORDER BY lower(name), lower(coalesce(strength, '')), created_at`;
export const SHEET_TYPED_SQL = `SELECT * FROM ${SHEET_TYPED_TABLE} WHERE scope_key = ?`;
export const SHEET_SAID_SQL = `SELECT * FROM ${SHEET_SAID_TABLE} WHERE scope_key = ?`;
export const SHEET_TYPED_OF_ROW_SQL = `SELECT * FROM ${SHEET_TYPED_TABLE} WHERE row_id = ?`;
/** The signed-in account's own row, for the one fact the keeper's rule asks of it. */
export const SHEET_USER_SQL = `SELECT id, ${userSpecialtiesColumn()} FROM users WHERE id = ?`;

/** The value the queries ask for: the mission's id, or the organization's key. */
export function sheetScope(missionId: string | null | undefined): string {
  return scopeKeyOf(missionId ?? null);
}

const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const flag = (v: unknown): boolean => v === 1 || v === true || v === '1' || v === 'true';

function json<T>(v: unknown, fallback: T): T {
  if (typeof v !== 'string' || v === '') return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
}

/** A stored number as it is: the number itself, or nothing. Never rounded, never changed. */
function storedNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  return readSheetNumber(v) ?? null;
}

const isPart = (v: unknown): v is SheetPart => SHEET_PARTS.some((p) => p === v);

// ── A row ──────────────────────────────────────────────────────────────────────────────────

/** One synced row in the shape the shared rules read. Null for a row without an id or a name. */
export function sheetRowOf(r: Row): DrugSheetRow | null {
  const id = text(r.id);
  const name = text(r.name);
  if (!id || !name) return null;
  const missionId = text(r.mission_id);
  return {
    id,
    missionId,
    scopeKey: text(r.scope_key) ?? scopeKeyOf(missionId),
    drugKey: text(r.drug_key),
    name,
    strength: text(r.strength),
    amountUnit: text(r.amount_unit),
    onSite: ON_SITE_VALUES.find((v) => v === r.on_site) ?? 'not_known',
    amount: storedNumber(r.amount),
    amountNote: text(r.amount_note),
    onSiteByName: text(r.on_site_by_name),
    onSiteAt: syncTimestamp(r.on_site_at),
    needed: flag(r.needed),
    neededAmount: storedNumber(r.needed_amount),
    neededNote: text(r.needed_note),
    neededByName: text(r.needed_by_name),
    neededAt: syncTimestamp(r.needed_at),
    note: text(r.note),
    source: r.source === 'local_report' ? 'local_report' : 'team',
    reportedByName: text(r.reported_by_name),
    updatedById: text(r.updated_by_id),
    updatedByName: text(r.updated_by_name),
    updatedAt: syncTimestamp(r.updated_at) ?? '',
    createdAt: syncTimestamp(r.created_at) ?? '',
  };
}

// ── What this phone typed and has not sent ─────────────────────────────────────────────────

export interface TypedPart {
  /** `<row id>:<part>`. */
  id: string;
  rowId: string;
  part: SheetPart;
  /** The part as the person last saw it before they changed it. */
  seen: Record<string, unknown> | null;
  /** The row's count unit as the person saw it beside a number. */
  unit: string | null;
  typedAt: string;
}

export const typedId = (rowId: string, part: SheetPart) => `${rowId}:${part}`;

export function typedPartsOf(rows: readonly Row[] | null | undefined): TypedPart[] {
  const out: TypedPart[] = [];
  for (const r of rows ?? []) {
    const id = text(r.id);
    const rowId = text(r.row_id);
    const typedAt = text(r.typed_at);
    if (!id || !rowId || !typedAt || !isPart(r.part)) continue;
    out.push({ id, rowId, part: r.part, seen: json<Record<string, unknown> | null>(r.seen, null), unit: text(r.unit), typedAt });
  }
  return out;
}

// ── What the server said ───────────────────────────────────────────────────────────────────

/** What was typed, kept so that it can be read and typed again. */
export interface TypedValue {
  values: Record<string, unknown>;
  unit: string | null;
  typedAt: string | null;
}

/** A change of this phone the server did not store, with its reason. */
export interface SaidNote {
  id: string;
  rowId: string;
  part: SheetPart;
  kind: 'refused' | 'unit_changed';
  typed: TypedValue;
  /** The server's own sentence for a refusal, as it came. */
  message: string | null;
  /** The row's unit now, for a number typed in another. */
  unit: string | null;
  at: string;
}

export const clashesId = (rowId: string) => `${rowId}:clashes`;

const DAY_MS = 24 * 60 * 60 * 1000;

function saidNotesOf(rows: readonly Row[]): SaidNote[] {
  const out: SaidNote[] = [];
  for (const r of rows) {
    const id = text(r.id);
    const rowId = text(r.row_id);
    if (!id || !rowId || !isPart(r.part) || (r.kind !== 'refused' && r.kind !== 'unit_changed')) continue;
    const typed = json<Partial<TypedValue> | null>(r.typed, null);
    const answer = json<{ message?: unknown; unit?: unknown } | null>(r.answer, null);
    out.push({
      id,
      rowId,
      part: r.part,
      kind: r.kind,
      typed: { values: typed?.values ?? {}, unit: text(typed?.unit), typedAt: text(typed?.typedAt) },
      message: text(answer?.message),
      unit: text(answer?.unit),
      at: text(r.at) ?? '',
    });
  }
  return out;
}

/**
 * The lines where two people changed the same part, as the server sent them, for a day after
 * each was stored (the server's own rule for the web's list). Two moments are set against each
 * other here, never the sheet's numbers.
 */
function clashesOf(rows: readonly Row[], nowMs: number): Map<string, DrugSheetChange[]> {
  const out = new Map<string, DrugSheetChange[]>();
  for (const r of rows) {
    const rowId = text(r.row_id);
    if (!rowId || r.kind !== 'clashes') continue;
    const lines = json<unknown>(r.answer, null);
    if (!Array.isArray(lines)) continue;
    const kept = (lines as DrugSheetChange[]).filter((line) => {
      const storedMs = line && typeof line.at === 'string' ? Date.parse(line.at) : NaN;
      return isPart(line?.part) && Number.isFinite(storedMs) && nowMs - storedMs < DAY_MS;
    });
    if (kept.length > 0) out.set(rowId, kept);
  }
  return out;
}

// ── The sheet ──────────────────────────────────────────────────────────────────────────────

/** A row as the phone draws it. */
export interface SheetRowOnPhone extends DrugSheetRowView {
  /** The parts this phone changed and has not sent yet. */
  waiting: SheetPart[];
  /** What the server did not store of this phone's changes. */
  said: SaidNote[];
}

/** The keys of the drug list that can still be picked: the organization's active rows, else the built-in list. */
export function listedKeys(drugRows: readonly Row[] | null | undefined): Set<string> {
  const rows = drugRows ?? [];
  if (rows.length === 0) return new Set(DRUG_LIST.map((d) => d.key));
  const keys = new Set<string>();
  for (const r of rows) {
    const key = text(r.key);
    if (key && flag(r.active)) keys.add(key);
  }
  return keys;
}

const listStateOf = (drugKey: string | null, keys: Set<string>): SheetListState => (drugKey === null ? 'typed' : keys.has(drugKey) ? 'listed' : 'not_in_list');

/** The sheet from the rows this phone holds, in the order the query gave them. */
export function sheetOnPhone(input: {
  rows: readonly Row[] | null | undefined;
  typedRows: readonly Row[] | null | undefined;
  saidRows: readonly Row[] | null | undefined;
  drugRows: readonly Row[] | null | undefined;
  nowMs: number;
}): SheetRowOnPhone[] {
  const keys = listedKeys(input.drugRows);
  const typed = typedPartsOf(input.typedRows);
  const said = saidNotesOf(input.saidRows ?? []);
  const clashes = clashesOf(input.saidRows ?? [], input.nowMs);
  const out: SheetRowOnPhone[] = [];
  for (const r of input.rows ?? []) {
    const row = sheetRowOf(r);
    if (!row) continue;
    out.push({
      ...row,
      listState: listStateOf(row.drugKey, keys),
      clashes: clashes.get(row.id) ?? [],
      waiting: SHEET_PARTS.filter((part) => typed.some((p) => p.rowId === row.id && p.part === part)),
      said: said.filter((note) => note.rowId === row.id),
    });
  }
  return out;
}

// ── The doors ──────────────────────────────────────────────────────────────────────────────

/** Who keeps the sheet, from the mission's settings row on this phone (none: the default). */
export function keepersOf(settingsRow: Row | null | undefined): SheetKeepers {
  return missionAnesthesiaSettingsOf(settingsRow ?? null).sheetKeepers;
}

function holdsAnesthesia(userRow: Row | null | undefined): boolean {
  const list = json<unknown>(userRow?.[USER_SPECIALTIES_KEY], null);
  return Array.isArray(list) && list.includes(ANESTHESIA_SPECIALTY_NAME);
}

/**
 * The signed-in account's standing on the sheet's mission, from the rows this phone holds: the
 * facts the shared rules ask for, and nothing decided here. An organization that keeps no
 * missions has one sheet of its own: no membership, never completed.
 */
export function sheetStandingOnPhone(input: {
  missionId: string | null;
  userId: string | null | undefined;
  isAdmin: boolean;
  members: readonly Row[] | null | undefined;
  markerRows: readonly Row[] | null | undefined;
  missionRow: Row | null | undefined;
  userRow: Row | null | undefined;
}): SheetStanding {
  const { missionId, userId } = input;
  const onMission = missionId === null || (!!userId && (membershipByUser(input.members).get(userId) ?? []).includes(missionId));
  return {
    isAdmin: input.isAdmin,
    markers: markersOfPerson(markersFromRows(input.markerRows), missionId, userId),
    isCurrentMember: onMission,
    missionCompleted: missionId !== null && text(input.missionRow?.status) === 'completed',
    holdsAnesthesia: holdsAnesthesia(input.userRow),
  };
}

/** The doors the screen draws: what the shared rules say for this standing. Not a right. */
export function sheetDoors(standing: SheetStanding, keepers: SheetKeepers): { read: boolean; keep: boolean } {
  return { read: mayReadDrugSheet(standing), keep: mayKeepDrugSheet(standing, keepers) };
}
