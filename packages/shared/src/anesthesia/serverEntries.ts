// packages/shared/src/anesthesia/serverEntries.ts
// The entry tables the server's entry routes take (docs/features/anesthesia/round-2/contract.md,
// Routes): the eight of the first contract and the two of round 2, drips and handoffs. The
// append-only, strike, replace and addendum rules are the same for all of them.
//
// The first contract's lists (ENTRY_ROUTE_SEGMENTS, ANESTHESIA_TABLE_ORDER in api.ts) are left as
// they are: the phone builds its upload list from them, and it starts sending the two new tables
// in the phase that charts them. Until then the server's routes read the lists here. Pure.
import {
  ENTRY_ROUTE_SEGMENTS,
  camelKeys,
  readEntryBase,
  validateEntryInput,
  validateEntryPatch,
  type EntryInputBase,
  type EntryInputByTable,
  type EntryPatch,
  type EntryRowByTable,
  type EntryTableName,
  type ValidationResult,
} from './api';
import {
  HANDOFFS_SEGMENT,
  HANDOFFS_TABLE,
  validateHandoffFields,
  type CaseHandoffRow,
  type HandoffFields,
} from './handoffs';
import {
  INFUSION_STEPS_SEGMENT,
  INFUSION_STEPS_TABLE,
  validateInfusionStepFields,
  type CaseInfusionStepRow,
  type InfusionStepFields,
} from './infusions';

/** Round 2's entry tables, by the last part of their route. */
export const ROUND2_ENTRY_ROUTE_SEGMENTS = {
  [INFUSION_STEPS_SEGMENT]: INFUSION_STEPS_TABLE,
  [HANDOFFS_SEGMENT]: HANDOFFS_TABLE,
} as const;

export type Round2EntrySegment = keyof typeof ROUND2_ENTRY_ROUTE_SEGMENTS;
export type Round2EntryTableName = (typeof ROUND2_ENTRY_ROUTE_SEGMENTS)[Round2EntrySegment];

/** Every entry table the server's routes take: /api/anesthesia/{segment}. */
export const SERVER_ENTRY_ROUTE_SEGMENTS = { ...ENTRY_ROUTE_SEGMENTS, ...ROUND2_ENTRY_ROUTE_SEGMENTS } as const;

export type ServerEntrySegment = keyof typeof SERVER_ENTRY_ROUTE_SEGMENTS;
export type ServerEntryTableName = EntryTableName | Round2EntryTableName;

export function isServerEntrySegment(value: string): value is ServerEntrySegment {
  return Object.prototype.hasOwnProperty.call(SERVER_ENTRY_ROUTE_SEGMENTS, value);
}

export function isRound2EntryTable(table: string): table is Round2EntryTableName {
  return table === INFUSION_STEPS_TABLE || table === HANDOFFS_TABLE;
}

/** What a client uploads for one step of a drip: the entry fields and the drip's own. */
export type CaseInfusionStepInput = EntryInputBase & InfusionStepFields;
/** What a client uploads for a handoff. */
export type CaseHandoffInput = EntryInputBase & HandoffFields;

export interface ServerEntryInputByTable extends EntryInputByTable {
  case_infusion_steps: CaseInfusionStepInput;
  case_handoffs: CaseHandoffInput;
}

export interface ServerEntryRowByTable extends EntryRowByTable {
  case_infusion_steps: CaseInfusionStepRow;
  case_handoffs: CaseHandoffRow;
}

export interface ServerEntriesResponse<T = ServerEntryRowByTable[ServerEntryTableName]> {
  entries: T[];
}

export interface ServerEntryWriteResponse<T = ServerEntryRowByTable[ServerEntryTableName]> {
  entry: T;
  created?: boolean;
}

/** Reads one uploaded entry of any table the server takes. */
export function validateServerEntryInput<T extends ServerEntryTableName>(
  table: T,
  body: unknown,
): ValidationResult<ServerEntryInputByTable[T]> {
  if (!isRound2EntryTable(table)) {
    return validateEntryInput(table as EntryTableName, body) as ValidationResult<ServerEntryInputByTable[T]>;
  }
  const b = camelKeys(body);
  if (!b) return { ok: false, errors: ['Send the fields as a JSON object.'] };
  const errors: string[] = [];
  const base = readEntryBase(b, errors);
  const own = table === INFUSION_STEPS_TABLE ? validateInfusionStepFields(b) : validateHandoffFields(b);
  if (!own.ok) errors.push(...own.errors);
  if (errors.length > 0 || !own.ok) return { ok: false, errors };
  return { ok: true, value: { ...base, ...own.value } as ServerEntryInputByTable[T] };
}

/** Reads a change to a stored entry: a strike, and nothing else, for round 2's tables too. */
export function validateServerEntryPatch(table: ServerEntryTableName, body: unknown): ValidationResult<EntryPatch> {
  // Round 2's entries take a strike exactly as a dose does.
  return validateEntryPatch(isRound2EntryTable(table) ? 'case_doses' : table, body);
}
