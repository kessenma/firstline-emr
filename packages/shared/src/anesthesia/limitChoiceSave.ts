// packages/shared/src/anesthesia/limitChoiceSave.ts
// Saving the organization's choice of limit table (plan D22), as the admin screens of the web
// app and the phone decide it. Pure: no React, no fetch.
//
// Every choice is a row for the whole organization, so a save has to be meant:
// - A choice that is already in use is not saved again. With nothing picked yet, "off" is what
//   is in use, so an untouched form can never leave a row behind.
// - "Our own table" is not saved without at least one complete row.
// - The phone asks once more before it saves, and that question shows the table's source.
//
// No number is made or changed here: the rows and their words come from
// localAnestheticLimits.ts as they are.
import {
  PUBLISHED_TABLES,
  readOwnRows,
  rowText,
  type LimitSettings,
  type OwnRowDraft,
} from './localAnestheticLimits';

export const LIMIT_CHOICE_UNCHANGED = 'This is the choice in use. Nothing to save.';
export const OWN_TABLE_NEEDS_A_ROW = 'Your own table needs at least one complete row.';
/**
 * A choice that does not say its table is no choice. "No table" is said on purpose, with
 * `tableId: null`: read as that, a body without the field would switch the check off.
 */
export const LIMIT_CHOICE_NEEDS_A_TABLE = 'Say which table to use: tableId is the id of a table, or null for no table.';
/** Where the numbers of the organization's own table come from, said wherever it is shown. */
export const OWN_TABLE_SOURCE_LINE = "Source: your organization's own table, typed by an admin.";

const OWN_ROW_FIELDS: readonly (keyof OwnRowDraft)[] = ['name', 'mgPerKg', 'maxMg', 'epiMgPerKg', 'epiMaxMg'];

function sameOwnRows(a: readonly OwnRowDraft[], b: readonly OwnRowDraft[]): boolean {
  return a.length === b.length && a.every((row, i) => OWN_ROW_FIELDS.every((f) => row[f] === b[i][f]));
}

/**
 * True when two choices are one and the same: the same table and, for the organization's own
 * table, the same rows as typed. The rows of a draft count only while its choice is "own".
 */
export function sameLimitChoice(a: LimitSettings, b: LimitSettings): boolean {
  if (a.tableId !== b.tableId) return false;
  return a.tableId === 'own' ? sameOwnRows(a.ownRows, b.ownRows) : true;
}

/**
 * Why a draft can't be saved, or null when it can. `inUse` is the choice saved for the
 * organization; while nobody has picked, that is "off" (`DEFAULT_LIMIT_SETTINGS`).
 */
export function limitChoiceProblem(draft: LimitSettings, inUse: LimitSettings): string | null {
  if (draft.tableId === 'own') {
    const own = readOwnRows(draft.ownRows);
    if (own.errors.length > 0) return own.errors[0];
    if (own.rows.length === 0) return OWN_TABLE_NEEDS_A_ROW;
  }
  if (sameLimitChoice(draft, inUse)) return LIMIT_CHOICE_UNCHANGED;
  return null;
}

/** What the phone asks before a choice is saved for everyone. */
export interface LimitChoiceConfirm {
  title: string;
  /** The table's name, then where its numbers come from. */
  lines: string[];
  /** The label of the button that saves. */
  yes: string;
}

const USE_TABLE_TITLE = 'Use this table for the whole organization?';
const USE_TABLE_YES = 'Yes, use this table';

/** The question for a draft that `limitChoiceProblem` lets through. */
export function limitChoiceConfirm(draft: LimitSettings): LimitChoiceConfirm {
  if (draft.tableId === null) {
    return {
      title: 'Switch the limit check off for the whole organization?',
      lines: ['No table: no dose will show a share of a limit.'],
      yes: 'Yes, switch the check off',
    };
  }
  if (draft.tableId === 'own') {
    const { rows } = readOwnRows(draft.ownRows);
    return {
      title: USE_TABLE_TITLE,
      lines: ['Our own table', OWN_TABLE_SOURCE_LINE, ...rows.flatMap(rowText)],
      yes: USE_TABLE_YES,
    };
  }
  const table = PUBLISHED_TABLES.find((t) => t.id === draft.tableId);
  return {
    title: USE_TABLE_TITLE,
    lines: table
      ? [table.name, `Source: ${table.source}`, ...(table.sourceUrl ? [table.sourceUrl] : []), ...table.notes]
      : [],
    yes: USE_TABLE_YES,
  };
}
