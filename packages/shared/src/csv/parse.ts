/**
 * CSV reading shared by the web and phone bulk patient upload (RFC 4180).
 *
 * - Cells are separated by commas, records by LF or CRLF (a lone CR also ends a record).
 * - A cell that starts with a double quote is quoted: it may hold commas, line breaks and
 *   doubled quotes ("" stands for one "). Text after the closing quote up to the next comma
 *   is kept as is (lenient, like spreadsheet apps).
 * - A quote in the middle of an unquoted cell is an ordinary character.
 * - A byte order mark at the start (Excel's "CSV UTF-8") is dropped.
 * - Blank lines (a record with one empty cell) are skipped.
 *
 * Cells are returned exactly as written (no trimming): callers decide.
 */

export class CsvParseError extends Error {
  constructor(
    message: string,
    /** 1-based line of the file where the problem starts. */
    readonly line: number,
  ) {
    super(message);
    this.name = 'CsvParseError';
  }
}

export interface CsvRecord {
  cells: string[];
  /** 1-based line of the file where this record starts (records can span lines). */
  line: number;
}

export function parseCsvRecords(text: string): CsvRecord[] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records: CsvRecord[] = [];

  let cells: string[] = [];
  let cell = '';
  let inQuotes = false;
  let quoteStartLine = 1;
  let line = 1;
  let recordLine = 1;
  let atCellStart = true;

  const endCell = () => {
    cells.push(cell);
    cell = '';
    atCellStart = true;
  };
  const endRecord = () => {
    endCell();
    if (!(cells.length === 1 && cells[0].trim() === '')) {
      records.push({ cells, line: recordLine });
    }
    cells = [];
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n' || (ch === '\r' && input[i + 1] !== '\n')) line++;
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && atCellStart) {
      inQuotes = true;
      atCellStart = false;
      quoteStartLine = line;
    } else if (ch === ',') {
      endCell();
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      endRecord();
      line++;
      recordLine = line;
    } else {
      // Spaces before an opening quote don't make the cell unquoted (` "a, b"`).
      if (!(atCellStart && (ch === ' ' || ch === '\t'))) atCellStart = false;
      cell += ch;
    }
  }

  if (inQuotes) {
    throw new CsvParseError(
      `Line ${quoteStartLine}: a quoted cell is never closed (missing ")`,
      quoteStartLine,
    );
  }
  endRecord();
  return records;
}

/** Same as parseCsvRecords, cells only. */
export function parseCsv(text: string): string[][] {
  return parseCsvRecords(text).map((r) => r.cells);
}
