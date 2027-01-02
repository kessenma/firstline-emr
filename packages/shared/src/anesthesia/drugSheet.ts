// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// packages/shared/src/anesthesia/drugSheet.ts
// A mission's drugs sheet (docs/features/anesthesia/drugs-on-a-mission/README.md, D1, D7, D11):
// one row per drug and strength, with what people typed about what is on site and what is
// needed. Pure: the row's shape, the body of a save, who may read and who may keep the sheet,
// and the filters. The server asks the rules here and says in its answers what the caller may
// do (apps/web/lib/anesthesia/drugSheet.ts); a screen draws doors and decides nothing.
//
// The sheet is what people typed. Nothing in this file adds, subtracts, compares, sorts by or
// converts a stored number, and nothing reads a row as "enough" or "not enough". No field is a
// dose, a rate or a regimen: a strength is text as typed and is never parsed.
//
// A row has three parts that change apart (D11): on site, needed, and the rest. A save sends
// only the parts the person changed, each whole, with the time it was typed.
import { camelKeys, isUuid, type ValidationResult } from './api';
import { bool, has, listed, oneOf, text, type Body } from './bodyRead';
import { DRAFT_LABEL } from './catalog';
import { LEAD_IN_SENTENCE, leadsMission, mayChangeMissionAnesthesia, maySeeMissionAnesthesia, type MissionStanding } from './leadRights';
import type { SheetKeepers } from './missionSettings';

export const DRUG_SHEET_TABLE = 'mission_drug_sheet_rows';
export const DRUG_SHEET_CHANGES_TABLE = 'mission_drug_sheet_changes';

/** The route. */
export const DRUG_SHEET_PATH = '/api/anesthesia/drug-sheet';

/** The page's address for a mission, or for an organization that keeps no missions (`org`). */
export function drugSheetPagePath(missionId: string | null | undefined): string {
  return `/anesthesia-drugs/${missionId ? missionId : 'org'}`;
}

// ── The row ────────────────────────────────────────────────────────────────────────────────

export const ON_SITE_VALUES = ['yes', 'no', 'not_known'] as const;
export type OnSite = (typeof ON_SITE_VALUES)[number];

export const SHEET_PARTS = ['on_site', 'needed', 'row'] as const;
export type SheetPart = (typeof SHEET_PARTS)[number];

/** Which fields belong to which part. A part is always sent and stored whole. */
export const SHEET_PART_FIELDS = {
  on_site: ['onSite', 'amount', 'amountNote'],
  needed: ['needed', 'neededAmount', 'neededNote'],
  row: ['amountUnit', 'note'],
} as const satisfies Record<SheetPart, readonly string[]>;

export interface OnSiteValues {
  onSite: OnSite;
  amount: number | null;
  amountNote: string | null;
}
export interface NeededValues {
  needed: boolean;
  neededAmount: number | null;
  neededNote: string | null;
}
export interface RestValues {
  amountUnit: string | null;
  note: string | null;
}
export interface SheetPartValues {
  on_site: OnSiteValues;
  needed: NeededValues;
  row: RestValues;
}

/** The lengths the table holds (the plan's Data model). */
export const DRUG_SHEET_LIMITS = {
  name: 255,
  strength: 80,
  drugKey: 64,
  amountUnit: 16,
  amountNote: 40,
  neededNote: 40,
  note: 200,
  /** Rows on one sheet. */
  rows: 400,
  /** Lines of one row's history sent at once. */
  history: 100,
} as const;

/** The row the server stores and sends (camelCase, ISO timestamps). Every column of the table. */
export interface DrugSheetRow extends OnSiteValues, NeededValues, RestValues {
  id: string;
  missionId: string | null;
  scopeKey: string;
  /** Key in the drug list; null for a typed name. */
  drugKey: string | null;
  name: string;
  /** As typed. Never parsed. */
  strength: string | null;
  /** The account that typed the on-site part, and when they typed it. */
  onSiteByName: string | null;
  onSiteAt: string | null;
  neededByName: string | null;
  neededAt: string | null;
  source: 'team' | 'local_report';
  reportedByName: string | null;
  updatedById: string | null;
  updatedByName: string | null;
  updatedAt: string;
  createdAt: string;
}

/** One line of a row's history: one changed part, as it was and as it became. */
export interface DrugSheetChange {
  id: string;
  rowId: string;
  part: SheetPart;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  byName: string | null;
  /** When the person typed it. Null when the device's time was not used (it had not come yet). */
  typedAt: string | null;
  /** When the server stored it. */
  at: string;
  via: 'web' | 'phone' | 'report';
  /** False for the side of a clash that was not kept. */
  kept: boolean;
}

/** Where a row's name came from, as the list stands now. */
export type SheetListState = 'listed' | 'typed' | 'not_in_list';

/** A row as the page gets it: with its state in the drug list and the day's clashes. */
export interface DrugSheetRowView extends DrugSheetRow {
  listState: SheetListState;
  /** History lines of the last day where two people changed the same part (D11). */
  clashes: DrugSheetChange[];
}

/** The fields of one part of a row. */
export function partValuesOf<P extends SheetPart>(row: SheetPartValues['on_site'] & SheetPartValues['needed'] & SheetPartValues['row'], part: P): SheetPartValues[P] {
  const out: Record<string, unknown> = {};
  for (const field of SHEET_PART_FIELDS[part]) out[field] = (row as unknown as Record<string, unknown>)[field] ?? null;
  return out as unknown as SheetPartValues[P];
}

/** Two values of one part hold the same thing, field by field, as stored. */
export function samePartValues(part: SheetPart, a: object | null | undefined, b: object | null | undefined): boolean {
  const flat = (v: object | null | undefined) =>
    JSON.stringify(SHEET_PART_FIELDS[part].map((field) => (v as Record<string, unknown> | null | undefined)?.[field] ?? null));
  return flat(a) === flat(b);
}

/** Who typed a part last, and when: the line under a value. */
export function partStamp(row: DrugSheetRow, part: SheetPart): { byName: string | null; at: string | null } {
  if (part === 'on_site') return { byName: row.onSiteByName, at: row.onSiteAt };
  if (part === 'needed') return { byName: row.neededByName, at: row.neededAt };
  return { byName: row.updatedByName, at: row.updatedAt };
}

// ── Numbers (phase DR2A; the plan's "What the app does with a number") ─────────────────────
//
// A number is what a person typed, in the row's one count unit. The app stores it and shows it
// with who typed it and when. It works ONE thing out of it (D13, `shortBy` below): on one row,
// how many more are needed than are on site. No sum, no comparison between rows, no order by a
// number, no conversion, no rounding. A number that is not a whole number in range is refused,
// never changed into one.

/** DRAFT, NOT YET CHECKED BY A CLINICIAN: the units a row's count can be in. A typed word is taken too. */
export const SHEET_UNITS = ['ampoules', 'vials', 'bottles', 'bags', 'tablets', 'tubes', 'boxes'] as const;
export const SHEET_UNITS_NOTE = DRAFT_LABEL;

/** Whole, from 1 to 999999 (a draft): one to six digits, the first not a zero. */
const SHEET_NUMBER = /^[1-9][0-9]{0,5}$/;

export const SHEET_NUMBER_MESSAGE = 'A number is a whole number from 1 to 999999, typed in digits. Anything else goes in the note.';
export const SHEET_NUMBER_NEEDS_UNIT_MESSAGE = "A number needs the row's count unit. Choose the unit first.";
export const SHEET_ON_SITE_NUMBER_MESSAGE = 'A number on site goes with Yes only.';
export const SHEET_NEEDED_NUMBER_MESSAGE = 'A needed number goes with the Needed tick.';

/**
 * Reads a typed number: the number itself, null for nothing typed, undefined for anything that
 * is not a whole number from 1 to 999999 written in digits ("0", "20.5", "-3", "1000000",
 * "020", "2e1", "twenty"). It is read by its digits and never rounded or cut to fit.
 */
export function readSheetNumber(v: unknown): number | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string' && typeof v !== 'number') return undefined;
  const typed = String(v).trim();
  if (typed === '') return null;
  return SHEET_NUMBER.test(typed) ? Number(typed) : undefined;
}

// ── Who may read and who may keep the sheet (D7) ───────────────────────────────────────────

/** One account's standing on the sheet's mission. */
export interface SheetStanding extends MissionStanding {
  /** Holds the Anesthesia specialty. */
  holdsAnesthesia: boolean;
}

/**
 * Who reads the sheet: the mission's current members and admins. Anyone else gets the answer
 * of a mission that does not exist. A marker by itself is not enough.
 */
export function mayReadDrugSheet(s: Pick<MissionStanding, 'isAdmin' | 'isCurrentMember'>): boolean {
  return maySeeMissionAnesthesia(s);
}

/**
 * Who keeps the sheet (changes a row, adds one): an admin; the mission's head of anesthesia
 * (the named marker, a current member, a mission that is not completed); and, when the
 * mission's setting says `anesthesia_staff`, every current member who holds Anesthesia, while
 * the mission is not completed. On a completed mission only an admin still changes it.
 */
export function mayKeepDrugSheet(s: SheetStanding, keepers: SheetKeepers): boolean {
  if (!mayReadDrugSheet(s)) return false;
  if (s.isAdmin || leadsMission(s)) return true;
  return keepers === 'anesthesia_staff' && s.holdsAnesthesia && s.isCurrentMember && !s.missionCompleted;
}

/** What a person may do on the sheet beside reading it. */
export const SHEET_MOVES = ['keep', 'choose_keepers'] as const;
export type SheetMove = (typeof SHEET_MOVES)[number];

/**
 * The moves the server lists in every answer, so a screen shows a control only where the
 * server would carry the move out. `choose_keepers` is the settings rule (an admin, or the
 * mission's head of anesthesia): the choice is stored with the mission's Anesthesia settings.
 */
export function allowedSheetMoves(s: SheetStanding, keepers: SheetKeepers): SheetMove[] {
  if (!mayReadDrugSheet(s)) return [];
  const moves: SheetMove[] = [];
  if (mayKeepDrugSheet(s, keepers)) moves.push('keep');
  if (mayChangeMissionAnesthesia(s)) moves.push('choose_keepers');
  return moves;
}

export const SHEET_KEEP_REFUSED_MESSAGE = "Only the people who keep this mission's drugs sheet can change it.";
export const SHEET_ROW_EXISTS_MESSAGE = 'This drug and strength is already on the sheet.';
export const SHEET_FULL_MESSAGE = `A sheet holds at most ${DRUG_SHEET_LIMITS.rows} rows.`;

/** Who keeps the sheet, in words: the two choices of the mission's setting. */
export const SHEET_KEEPERS_WORDS: Record<SheetKeepers, string> = {
  lead: `The mission's ${LEAD_IN_SENTENCE} and admins`,
  anesthesia_staff: `The mission's ${LEAD_IN_SENTENCE}, admins, and everyone on the mission who holds Anesthesia`,
};
/** Said to a member who reads the sheet and does not keep it. */
export const SHEET_READ_ONLY = 'You can read this sheet. Only the people who keep it can change it.';

// ── The one comparison (D13) ───────────────────────────────────────────────────────────────

/** What `shortBy` reads of a row: its two numbers, the unit both are in, and the two values they go with. */
export type ShortByRow = Pick<DrugSheetRow, 'onSite' | 'amount' | 'needed' | 'neededAmount' | 'amountUnit'>;

/**
 * The only arithmetic on the sheet: the one subtraction of D13. On ONE row, when a needed
 * number and an on-site number were both typed in the row's one unit and needed is the larger,
 * how many more are needed than are on site. Otherwise nothing (null): the two are the same,
 * on site is the larger, a number is missing, the row has no unit or is not ticked needed.
 * "On site: No" and "Not known" are not read as zero, so they give nothing either.
 *
 * Nothing is added, nothing is compared between rows, and the answer orders nothing.
 * A guard (apps/web/lib/anesthesia/drugSheetNumbers.guard.test.ts) holds this the only
 * function of the feature that compares or subtracts a sheet number.
 */
export function shortBy(row: ShortByRow): number | null {
  if (row.onSite !== 'yes' || !row.needed || row.amountUnit === null) return null;
  if (row.amount === null || row.neededAmount === null) return null;
  return row.neededAmount > row.amount ? row.neededAmount - row.amount : null;
}

// ── The filters ────────────────────────────────────────────────────────────────────────────

/**
 * A filter is the person's question, never the app's verdict. "short" lists the rows that
 * carry the "short by" line; the rows keep their order, and nothing is counted.
 */
export const SHEET_FILTERS = ['all', 'needed', 'needed_not_on_site', 'short'] as const;
export type SheetFilter = (typeof SHEET_FILTERS)[number];

export function sheetRowPasses(filter: SheetFilter, row: ShortByRow): boolean {
  if (filter === 'needed') return row.needed;
  if (filter === 'needed_not_on_site') return row.needed && row.onSite !== 'yes';
  if (filter === 'short') return shortBy(row) !== null;
  return true;
}

// ── The body of a save ─────────────────────────────────────────────────────────────────────

/** One part as a save sends it: the whole part, when it was typed, and what the person saw before. */
export interface SheetPartInput<P extends SheetPart> {
  values: SheetPartValues[P];
  /** ISO time, by the sender's device. */
  typedAt: string;
  /** The part as the sender last saw it. Left out: the sender says nothing about it. */
  seen: SheetPartValues[P] | null;
  /**
   * With a number: the row's count unit as the sender saw it. When the row's unit is another by
   * the time the save arrives, the number is not stored and the sender is told (D11).
   */
  unit: string | null;
}

/** What PUT /api/anesthesia/drug-sheet takes: one row, new or stored, and the parts that changed. */
export interface DrugSheetSaveInput {
  /** A stored row. Null when `add` names a new one. */
  rowId: string | null;
  /** A new row: a drug of the list (with its key) or a typed name. */
  add: { drugKey: string | null; name: string; strength: string | null } | null;
  onSite?: SheetPartInput<'on_site'>;
  needed?: SheetPartInput<'needed'>;
  rest?: SheetPartInput<'row'>;
}

/** What happened to one part of a save. */
export type SheetPartOutcome =
  | { part: SheetPart; outcome: 'unchanged' }
  /** Stored. `replaced` is set when it took the place of a value the sender had not seen. */
  | { part: SheetPart; outcome: 'saved'; replaced: SheetPartStamp | null }
  /** Someone typed this part later than the sender did: theirs stands, the sender's is in the history. */
  | { part: SheetPart; outcome: 'not_kept'; stands: SheetPartStamp }
  /** The number was typed in a unit the row no longer has: not stored; it is in the history. `unit` is the row's now. */
  | { part: SheetPart; outcome: 'unit_changed'; unit: string | null };

/** A part's values with who typed them and when. */
export interface SheetPartStamp {
  values: Record<string, unknown>;
  byName: string | null;
  at: string | null;
}

export interface DrugSheetResponse {
  mission: { id: string | null; name: string; completed: boolean };
  keepers: SheetKeepers;
  /** What the caller may do beside reading. Worked out by the server, from the rules above. */
  may: SheetMove[];
  rows: DrugSheetRowView[];
}

export interface DrugSheetSaveResponse {
  row: DrugSheetRowView;
  outcomes: SheetPartOutcome[];
  may: SheetMove[];
}

export interface DrugSheetHistoryResponse {
  changes: DrugSheetChange[];
  /** There are more lines than were sent. */
  capped: boolean;
}

const PART_KEYS = { on_site: 'onSite', needed: 'needed', row: 'rest' } as const;

const isIsoTime = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v));

function readOnSite(b: Body, errors: string[], where: string): OnSiteValues | null {
  const onSite = oneOf(b.onSite, ON_SITE_VALUES);
  if (onSite === null) errors.push(`${where}.onSite must be ${listed(ON_SITE_VALUES)}.`);
  const amountNote = text(b.amountNote, DRUG_SHEET_LIMITS.amountNote);
  if (amountNote === undefined) errors.push(`${where}.amountNote is text of at most ${DRUG_SHEET_LIMITS.amountNote} characters.`);
  const amount = readSheetNumber(b.amount);
  if (amount === undefined) errors.push(`${where}.amount: ${SHEET_NUMBER_MESSAGE}`);
  else if (amount !== null && onSite !== null && onSite !== 'yes') errors.push(`${where}.amount: ${SHEET_ON_SITE_NUMBER_MESSAGE}`);
  return onSite === null || amountNote === undefined || amount === undefined || errors.length > 0 ? null : { onSite, amount, amountNote };
}

function readNeeded(b: Body, errors: string[], where: string): NeededValues | null {
  const needed = bool(b.needed);
  if (needed === null) errors.push(`${where}.needed must be true or false.`);
  const neededNote = text(b.neededNote, DRUG_SHEET_LIMITS.neededNote);
  if (neededNote === undefined) errors.push(`${where}.neededNote is text of at most ${DRUG_SHEET_LIMITS.neededNote} characters.`);
  const neededAmount = readSheetNumber(b.neededAmount);
  if (neededAmount === undefined) errors.push(`${where}.neededAmount: ${SHEET_NUMBER_MESSAGE}`);
  // The form ticks Needed when a number is typed, where the person sees it. Nothing is ticked here.
  else if (neededAmount !== null && needed === false) errors.push(`${where}.neededAmount: ${SHEET_NEEDED_NUMBER_MESSAGE}`);
  return needed === null || neededNote === undefined || neededAmount === undefined || errors.length > 0 ? null : { needed, neededAmount, neededNote };
}

function readRest(b: Body, errors: string[], where: string): RestValues | null {
  const note = text(b.note, DRUG_SHEET_LIMITS.note);
  if (note === undefined) errors.push(`${where}.note is text of at most ${DRUG_SHEET_LIMITS.note} characters.`);
  const amountUnit = text(b.amountUnit, DRUG_SHEET_LIMITS.amountUnit);
  if (amountUnit === undefined) errors.push(`${where}.amountUnit is a word of at most ${DRUG_SHEET_LIMITS.amountUnit} characters.`);
  return note === undefined || amountUnit === undefined ? null : { amountUnit, note };
}

const READERS = { on_site: readOnSite, needed: readNeeded, row: readRest } as const;
/** The keys a part's body may hold: its fields that can be typed, and the two about the save. */
const PART_BODY_KEYS: Record<SheetPart, readonly string[]> = {
  on_site: ['onSite', 'amount', 'amountNote', 'unit', 'typedAt', 'seen'],
  needed: ['needed', 'neededAmount', 'neededNote', 'unit', 'typedAt', 'seen'],
  row: ['amountUnit', 'note', 'typedAt', 'seen'],
};

function readPart<P extends SheetPart>(part: P, raw: unknown, errors: string[]): SheetPartInput<P> | null {
  const where = PART_KEYS[part];
  const b = camelKeys(raw);
  if (!b) {
    errors.push(`${where} must be an object.`);
    return null;
  }
  for (const key of Object.keys(b)) {
    if (!PART_BODY_KEYS[part].includes(key)) errors.push(`${where}.${key} is not a field of this part of a row.`);
  }
  const read = READERS[part] as (b: Body, errors: string[], where: string) => SheetPartValues[P] | null;
  const before = errors.length;
  const values = read(b, errors, where);
  if (!isIsoTime(b.typedAt)) errors.push(`${where}.typedAt must be the time it was typed (ISO).`);
  let seen: SheetPartValues[P] | null = null;
  if (has(b, 'seen') && b.seen !== null) {
    const s = camelKeys(b.seen);
    if (!s) errors.push(`${where}.seen must be an object.`);
    else seen = read(s, errors, `${where}.seen`);
  }
  // A number is sent with the unit the sender saw beside it.
  const unit = part === 'row' ? null : text(b.unit, DRUG_SHEET_LIMITS.amountUnit);
  if (unit === undefined) errors.push(`${where}.unit is a word of at most ${DRUG_SHEET_LIMITS.amountUnit} characters.`);
  const numbered = values !== null && ((values as Partial<OnSiteValues>).amount ?? (values as Partial<NeededValues>).neededAmount ?? null) !== null;
  if (numbered && !unit) errors.push(`${where}: ${SHEET_NUMBER_NEEDS_UNIT_MESSAGE}`);
  if (values === null || errors.length > before) return null;
  return { values, typedAt: b.typedAt as string, seen, unit: unit ?? null };
}

/** Reads the body of a save. Any field that is not the sheet's is refused. */
export function validateDrugSheetSave(body: unknown): ValidationResult<DrugSheetSaveInput> {
  const b = camelKeys(body);
  if (!b) return { ok: false, errors: ['The body must be an object.'] };
  const errors: string[] = [];
  for (const key of Object.keys(b)) {
    if (!['missionId', 'rowId', 'add', 'onSite', 'needed', 'rest'].includes(key)) errors.push(`${key} is not a field of the drugs sheet.`);
  }
  const value: DrugSheetSaveInput = { rowId: null, add: null };
  const hasRow = has(b, 'rowId') && b.rowId !== null;
  const hasAdd = has(b, 'add') && b.add !== null;
  if (hasRow === hasAdd) errors.push('Send rowId for a row on the sheet, or add for a new one.');
  if (hasRow) {
    if (isUuid(b.rowId)) value.rowId = b.rowId.toLowerCase();
    else errors.push('rowId must be a uuid.');
  }
  if (hasAdd) {
    const a = camelKeys(b.add);
    if (!a) errors.push('add must be an object.');
    else {
      const name = text(a.name, DRUG_SHEET_LIMITS.name);
      if (!name) errors.push(`add.name is required, at most ${DRUG_SHEET_LIMITS.name} characters.`);
      const strength = text(a.strength, DRUG_SHEET_LIMITS.strength);
      if (strength === undefined) errors.push(`add.strength is text of at most ${DRUG_SHEET_LIMITS.strength} characters.`);
      const drugKey = text(a.drugKey, DRUG_SHEET_LIMITS.drugKey);
      if (drugKey === undefined) errors.push(`add.drugKey is text of at most ${DRUG_SHEET_LIMITS.drugKey} characters.`);
      if (name && strength !== undefined && drugKey !== undefined) value.add = { drugKey, name, strength };
    }
  }
  for (const part of SHEET_PARTS) {
    const key = PART_KEYS[part];
    if (!has(b, key) || b[key] === null) continue;
    const read = readPart(part, b[key], errors);
    if (read) (value as unknown as Record<string, unknown>)[key] = read;
  }
  if (hasRow && !has(b, 'onSite') && !has(b, 'needed') && !has(b, 'rest')) errors.push('Send at least one part of the row: onSite, needed or rest.');
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value };
}

/** The parts a save carries, in the order they are stored. */
export function partsOfSave(input: DrugSheetSaveInput): { part: SheetPart; input: SheetPartInput<SheetPart> }[] {
  const out: { part: SheetPart; input: SheetPartInput<SheetPart> }[] = [];
  if (input.rest) out.push({ part: 'row', input: input.rest });
  if (input.onSite) out.push({ part: 'on_site', input: input.onSite });
  if (input.needed) out.push({ part: 'needed', input: input.needed });
  return out;
}

/**
 * The clash rule for one part (D11): the one typed last is kept. `typedMs` is the time the
 * change was typed, `standsMs` the time the stored part was typed (null when nobody has). A
 * change typed before the stored one is not kept. The two are moments, never the sheet's numbers.
 */
export function typedLast(typedMs: number, standsMs: number | null): boolean {
  return standsMs === null || !(typedMs < standsMs);
}
