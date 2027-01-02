/**
 * CSV writing (RFC 4180): the other half of parse.ts, for a file a person opens in a
 * spreadsheet.
 *
 * - A cell that holds a comma, a double quote or a line break is quoted; a quote inside it is
 *   doubled. Records end with CRLF.
 * - Text is never read as a formula. Text that starts with `=`, `+`, `-` or `@` (also after
 *   spaces, a tab or a carriage return) gets a leading apostrophe, so a spreadsheet shows it as
 *   the text it is instead of running it. What a person typed can start with any of them.
 * - A `number` is written as its own digits. Digits that arrive as TEXT ("-5") are text and are
 *   guarded like any other text: the caller says what is a number by its type.
 */

export type CsvValue = string | number | null | undefined;

/** Text a spreadsheet would run: one of = + - @ first, or first after white space. */
const STARTS_A_FORMULA = /^\s*[=+\-@]/;

export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const safe = STARTS_A_FORMULA.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function csvLine(cells: readonly CsvValue[]): string {
  return cells.map(csvCell).join(',');
}

/** The whole file: one record per line, each ended with CRLF. */
export function toCsv(records: readonly (readonly CsvValue[])[]): string {
  return records.map((cells) => `${csvLine(cells)}\r\n`).join('');
}
