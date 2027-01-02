// apps/mobile/src/utils/anesthesia/limitChoice.ts
// Which table of local anesthetic limits the organization uses (plan D22), read from the synced
// `la_limit_tables`: every choice is a row, and the row with the newest `picked_at` is in use.
// No row, or a row without a table: the check is off. Pure.
//
// The server stores only the choice (and the organization's own rows, as typed). The published
// tables' numbers stay in @firstline/shared/anesthesia (localAnestheticLimits.ts).
import {
  DEFAULT_LIMIT_SETTINGS,
  LIMIT_TABLE_IDS,
  OWN_TABLE_SOURCE_LINE,
  PUBLISHED_TABLES,
  formatClock,
  formatDay,
  toMs,
  type LimitSettings,
  type LimitTable,
  type OwnRowDraft,
} from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { json, text, type Row } from './rows';

export interface LimitChoice {
  settings: LimitSettings;
  /** Who picked it and when. Null while nobody has chosen. */
  pickedByName: string | null;
  pickedAt: string | null;
}

export const NO_LIMIT_CHOICE: LimitChoice = { settings: DEFAULT_LIMIT_SETTINGS, pickedByName: null, pickedAt: null };

const OWN_FIELDS: readonly (keyof OwnRowDraft)[] = ['name', 'mgPerKg', 'maxMg', 'epiMgPerKg', 'epiMaxMg'];

function ownRowsFrom(v: unknown): OwnRowDraft[] {
  const raw = json<unknown[]>(v, []);
  if (!Array.isArray(raw)) return [];
  return raw.map((row) => {
    const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
    const out = {} as OwnRowDraft;
    for (const f of OWN_FIELDS) out[f] = typeof r[f] === 'string' ? (r[f] as string) : '';
    return out;
  });
}

/** The choice in use: the newest row. Times are compared as moments, not as text. */
export function currentLimitChoice(rows: readonly Row[] | undefined): LimitChoice {
  let best: { row: Row; ms: number } | null = null;
  for (const row of rows ?? []) {
    const ms = toMs(text(row.picked_at)) ?? 0;
    if (!best || ms > best.ms) best = { row, ms };
  }
  if (!best) return NO_LIMIT_CHOICE;
  const tableId = LIMIT_TABLE_IDS.find((id) => id === best!.row.table_id) ?? null;
  return {
    settings: { tableId, ownRows: ownRowsFrom(best.row.own_rows) },
    pickedByName: text(best.row.picked_by_name),
    pickedAt: text(best.row.picked_at),
  };
}

/** "Picked by Amira Haddad on 19 Dec 2026, 14:05", or null while nobody has chosen. */
export function pickedLine(choice: LimitChoice): string | null {
  if (!choice.pickedAt) return null;
  const day = formatDay(choice.pickedAt);
  const time = formatClock(choice.pickedAt);
  return choice.pickedByName
    ? t('Picked by {name} on {day}, {time}', { name: choice.pickedByName, day, time })
    : t('Picked on {day}, {time}', { day, time });
}

/** One line for a list row: which table is in use, or that the check is off. */
export function limitChoiceLine(table: LimitTable | null): string {
  if (!table) return t('Limit check off. An admin chooses the table.');
  const unreadable = table.unreadable?.length ?? 0;
  if (unreadable > 0) {
    return `Limit check on. Table: ${table.name}. ${unreadable === 1 ? '1 row' : `${unreadable} rows`} can't be read and ${unreadable === 1 ? 'is' : 'are'} not checked.`;
  }
  return t('Limit check on. Table: {table}.', { table: table.name });
}

/** Where the numbers of the table in use come from, for people who can't change it. */
export function limitSourceLines(choice: LimitChoice, table: LimitTable | null): string[] {
  if (!table) return [];
  const published = PUBLISHED_TABLES.find((t) => t.id === table.id);
  if (published) return [`Source: ${published.source}`, ...(published.sourceUrl ? [published.sourceUrl] : [])];
  return [OWN_TABLE_SOURCE_LINE];
}
