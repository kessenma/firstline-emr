// Docs: https://docs.firstline.care/command-line/cases/
// packages/shared/src/my-cases/importCsv.ts
//
// The spreadsheet (CSV) side of the import (D17; contract: Import): a file into the rows
// POST /api/my-cases/import takes, and rows back into a file. The header row names the columns;
// common spellings are accepted ("MRN", "Record number", "Date"). Nothing here matches
// patients: the server does that, and lists what it can't match.
//
// The web's import dialog reads files with the same columns and spellings
// (apps/web/components/my-cases/importCsv.ts), so one file works in the browser and in
// `firstline cases import`.

import { parseCsvRecords } from '../csv';
import { MY_CASES_LIMITS, type ImportRow } from './api';

/** The columns, in the order the template lists them. */
export const IMPORT_COLUMNS = [
  'mrn',
  'firstName',
  'lastName',
  'dob',
  'plannedOn',
  'operation',
  'room',
  'listPosition',
  'plannedMinutes',
  'standby',
  'surgeonEmail',
  'anesthesiaName',
] as const;

export type ImportColumn = (typeof IMPORT_COLUMNS)[number];

/** Header spellings, lower-case letters only ("Record number" → "recordnumber"). */
export const IMPORT_COLUMN_ALIASES: Readonly<Record<string, ImportColumn>> = {
  mrn: 'mrn',
  recordnumber: 'mrn',
  record: 'mrn',
  firstname: 'firstName',
  first: 'firstName',
  lastname: 'lastName',
  last: 'lastName',
  surname: 'lastName',
  dob: 'dob',
  dateofbirth: 'dob',
  birthdate: 'dob',
  plannedon: 'plannedOn',
  day: 'plannedOn',
  date: 'plannedOn',
  surgerydate: 'plannedOn',
  operation: 'operation',
  procedure: 'operation',
  room: 'room',
  theatre: 'room',
  order: 'listPosition',
  listposition: 'listPosition',
  position: 'listPosition',
  place: 'listPosition',
  placeintheday: 'listPosition',
  plannedminutes: 'plannedMinutes',
  minutes: 'plannedMinutes',
  duration: 'plannedMinutes',
  standby: 'standby',
  surgeonemail: 'surgeonEmail',
  surgeon: 'surgeonEmail',
  anesthesianame: 'anesthesiaName',
  anesthesia: 'anesthesiaName',
  anaesthesia: 'anesthesiaName',
};

/** The header line of the template file. */
export const IMPORT_TEMPLATE_HEADER = IMPORT_COLUMNS.join(',');

const headerKey = (h: string) => h.trim().toLowerCase().replace(/[^a-z]/g, '');

/** The column a header cell names, or null when no column has that spelling. */
export function importColumnOf(header: string): ImportColumn | null {
  return IMPORT_COLUMN_ALIASES[headerKey(header)] ?? null;
}

export interface ParsedImport {
  rows: ImportRow[];
  /** Spreadsheet line of each row (for the unmatched list). */
  lines: number[];
  /** Each row's cells as typed (trimmed), for the fix-the-rows step. */
  cells: ImportCells[];
  /** Header cells nobody reads (shown, so a typo is seen). */
  ignored: string[];
  problems: string[];
}

const toInt = (s: string): number | null => {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isInteger(n) ? n : NaN;
};

/** 29/12/2026 or 2026-12-29 → 2026-12-29 (day first, as the missions' paper lists write it). */
export function normaliseImportDay(s: string): string {
  const t = s.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]!.padStart(2, '0')}-${iso[3]!.padStart(2, '0')}`;
  const dmy = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(t);
  if (dmy) return `${dmy[3]}-${dmy[2]!.padStart(2, '0')}-${dmy[1]!.padStart(2, '0')}`;
  return t;
}

const STANDBY_YES = ['yes', 'y', 'true', '1', 'x'];

/** One row's cells as typed, by column (trimmed; a missing column is absent). */
export type ImportCells = Partial<Record<ImportColumn, string>>;

/**
 * One row's cells into an import row, with what is wrong in it (a value that isn't a whole
 * number is left out of the row). The reader and the web's fix-the-rows step both use it.
 */
export function importRowFromCells(cells: ImportCells): { row: ImportRow; problems: string[] } {
  const get = (c: ImportColumn) => (cells[c] ?? '').trim();
  const problems: string[] = [];
  const row: ImportRow = {
    plannedOn: normaliseImportDay(get('plannedOn')),
    operation: get('operation'),
  };
  const text = (c: ImportColumn) => get(c) || null;
  row.mrn = text('mrn');
  row.firstName = text('firstName');
  row.lastName = text('lastName');
  row.dob = get('dob') ? normaliseImportDay(get('dob')) : null;
  row.room = text('room');
  const lp = toInt(get('listPosition'));
  if (lp !== null && Number.isNaN(lp)) problems.push('the order is not a whole number.');
  else if (lp !== null) row.listPosition = lp;
  const pm = toInt(get('plannedMinutes'));
  if (pm !== null && Number.isNaN(pm)) problems.push('the minutes are not a whole number.');
  else if (pm !== null) row.plannedMinutes = pm;
  const sb = get('standby').toLowerCase();
  if (sb) row.standby = STANDBY_YES.includes(sb);
  row.surgeonEmail = text('surgeonEmail');
  row.anesthesiaName = text('anesthesiaName');
  return { row, problems };
}

export function parseImportCsv(text: string): ParsedImport {
  const out: ParsedImport = { rows: [], lines: [], cells: [], ignored: [], problems: [] };
  let records;
  try {
    records = parseCsvRecords(text);
  } catch (e) {
    out.problems.push(e instanceof Error ? e.message : 'The file could not be read as CSV.');
    return out;
  }
  if (records.length === 0) {
    out.problems.push('The file is empty.');
    return out;
  }
  const header = records[0]!.cells;
  const columns: Array<ImportColumn | null> = header.map(importColumnOf);
  out.ignored = header.filter((h, i) => columns[i] === null && h.trim() !== '');
  if (!columns.includes('plannedOn') || !columns.includes('operation')) {
    out.problems.push('The header row needs at least plannedOn (the day) and operation.');
    return out;
  }
  const body = records.slice(1);
  if (body.length > MY_CASES_LIMITS.importRowsMax) {
    out.problems.push(`At most ${MY_CASES_LIMITS.importRowsMax} rows at a time; this file has ${body.length}.`);
    return out;
  }
  for (const rec of body) {
    if (rec.cells.every((c) => c.trim() === '')) continue;
    const cells: ImportCells = {};
    columns.forEach((c, i) => {
      // The first column of a name wins, as before.
      if (c && cells[c] === undefined) cells[c] = (rec.cells[i] ?? '').trim();
    });
    const { row, problems } = importRowFromCells(cells);
    for (const p of problems) out.problems.push(`Line ${rec.line}: ${p}`);
    out.rows.push(row);
    out.lines.push(rec.line);
    out.cells.push(cells);
  }
  if (out.rows.length === 0) out.problems.push('The file has a header but no rows.');
  return out;
}

// ── Writing ──

/**
 * One CSV cell: quoted when it holds a comma, a quote or a line break. A cell that starts with
 * `=`, `+`, `-` or `@` gets a leading apostrophe, so a spreadsheet shows it as text instead of
 * running it as a formula (a typed operation or name could start with one).
 */
export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value);
  if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Lines into a CSV file (CRLF, as spreadsheets write them; a final line break). */
export function csvText(lines: ReadonlyArray<ReadonlyArray<string | number | boolean | null | undefined>>): string {
  return lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Import rows back into a file the import reads (the template's columns, in its order). */
export function importRowsCsv(rows: readonly ImportRow[]): string {
  return csvText([
    [...IMPORT_COLUMNS],
    ...rows.map((r) => [
      r.mrn ?? null,
      r.firstName ?? null,
      r.lastName ?? null,
      r.dob ?? null,
      r.plannedOn,
      r.operation,
      r.room ?? null,
      r.listPosition ?? null,
      r.plannedMinutes ?? null,
      r.standby === undefined ? null : r.standby,
      r.surgeonEmail ?? null,
      r.anesthesiaName ?? null,
    ]),
  ]);
}
