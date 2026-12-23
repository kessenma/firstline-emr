// packages/shared/i18n-tools/csv.cjs
//
// Reading and writing the review files (docs/features/languages/contract.md → The review
// file). The writer has one shape. The reader takes what a spreadsheet makes of that shape:
// a byte order mark kept or dropped, UTF-16, CRLF or CR line ends, `;` or a tab between
// cells, quotes around every cell or none, a line break typed inside a cell, empty columns
// and empty lines at the end.
"use strict";

const BOM = "\ufeff";

/** The columns of a review file, in order. */
const COLUMNS = ["id", "audience", "safety", "english", "form", "translation", "where", "note", "status", "reviewer", "reviewed_on", "previous"];

/**
 * Bytes of a file as text. A file that is not Unicode is refused: a spreadsheet that saved
 * "CSV" in an old code page has already replaced the Arabic letters, and reading it as
 * anything would bring that loss in without a word.
 */
function decodeBytes(buf) {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return { text: strict(buf.subarray(3)), encoding: "utf-8 with a byte order mark" };
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(buf.subarray(2)), encoding: "utf-16 (little endian)" };
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(buf.subarray(2)), encoding: "utf-16 (big endian)" };
  // UTF-16 without a mark: every second byte of the header is zero.
  if (buf.length >= 8 && buf[1] === 0 && buf[3] === 0 && buf[5] === 0) return { text: new TextDecoder("utf-16le").decode(buf), encoding: "utf-16 (little endian, no mark)" };
  return { text: strict(buf), encoding: "utf-8" };
}

function strict(buf) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    const err = new Error(
      "this file is not saved as Unicode (UTF-8). In Excel choose \"CSV UTF-8 (comma delimited)\"; in Numbers export CSV with the encoding \"Unicode (UTF-8)\". Nothing was read.",
    );
    err.code = "NOT_UNICODE";
    throw err;
  }
}

/** Which character separates the cells: the one the header row uses most (`,`, `;` or a tab). */
function sniffDelimiter(text) {
  const firstLine = text.split(/\r\n|\n|\r/, 1)[0] || "";
  let best = ",";
  let most = -1;
  for (const d of [",", ";", "\t"]) {
    const n = firstLine.split(d).length - 1;
    if (n > most) (most = n), (best = d);
  }
  return best;
}

/**
 * Reads CSV text into rows of cells. Line breaks inside a quoted cell stay in the cell.
 * A quote in the middle of an unquoted cell is kept as a character. Rows whose cells are
 * all empty are dropped. Each row carries the line it started on.
 */
function parseCsv(text, delimiter) {
  if (text.startsWith(BOM)) text = text.slice(1);
  const d = delimiter || sniffDelimiter(text);
  const rows = [];
  let cells = [];
  let cell = "";
  let quoted = false;
  let wasQuoted = false;
  let line = 1;
  let startLine = 1;
  const endCell = () => {
    cells.push(cell);
    cell = "";
    wasQuoted = false;
  };
  const endRow = () => {
    endCell();
    if (cells.some((c) => c !== "")) rows.push({ cells, line: startLine });
    cells = [];
    startLine = line;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') (cell += '"'), i++;
        else quoted = false;
      } else if (ch === "\r") {
        if (text[i + 1] === "\n") i++;
        cell += "\n";
        line++;
      } else {
        if (ch === "\n") line++;
        cell += ch;
      }
    } else if (ch === '"' && cell === "" && !wasQuoted) {
      quoted = true;
      wasQuoted = true;
    } else if (ch === d) endCell();
    else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      line++;
      endRow();
    } else cell += ch;
  }
  if (cell !== "" || cells.length) endRow();
  return { rows, delimiter: d, unclosedQuote: quoted };
}

/** A value as it stands in a cell: no line break and no tab (`\n` and `\t` are written out). */
function toCell(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/\t/g, "\\t");
}

/** The value a cell stands for. A line break typed inside the cell counts as one too. */
function fromCell(text) {
  let out = "";
  const s = String(text ?? "").replace(/\r\n|\r/g, "\n");
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && i + 1 < s.length) {
      const next = s[i + 1];
      if (next === "n") (out += "\n"), i++;
      else if (next === "t") (out += "\t"), i++;
      else if (next === "\\") (out += "\\"), i++;
      else out += "\\";
    } else out += s[i];
  }
  return out;
}

/** A spreadsheet reads a cell that starts with one of these as a formula. */
const FORMULA_START = /^[=+\-@]/;

/**
 * One cell, quoted the same way every time: quotes only where they are needed. A cell that
 * would be read as a formula gets a space in front (and so quotes); the reader takes that
 * space away again.
 */
function quoteCell(value) {
  let s = toCell(value);
  if (FORMULA_START.test(s)) s = " " + s;
  return /[",;]|^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/** Takes away the space the writer put in front of a formula-like cell. */
function unguard(text) {
  return /^ [=+\-@]/.test(text) ? text.slice(1) : text;
}

/** The file text: byte order mark, header, one line per row, `\n` line ends. */
function writeCsv(columns, rows) {
  const lines = [columns.join(",")];
  for (const row of rows) lines.push(columns.map((c) => quoteCell(row[c])).join(","));
  return BOM + lines.join("\n") + "\n";
}

/**
 * Reads a review file into objects keyed by column name. Columns are found by name, in any
 * order; columns without a name are dropped; columns with an unknown name are counted and
 * left alone. Cells are returned as values (`\n` read back).
 */
function readTable(text, delimiter) {
  const parsed = parseCsv(text, delimiter);
  const [head, ...body] = parsed.rows;
  if (!head) return { columns: [], rows: [], delimiter: parsed.delimiter, unknownColumns: {}, unclosedQuote: parsed.unclosedQuote };
  const names = head.cells.map((c) => c.trim().toLowerCase().replace(/\s+/g, "_").replace(/^["'\u201c\u201d]+|["'\u201c\u201d]+$/g, ""));
  const unknownColumns = {};
  const rows = [];
  for (const r of body) {
    const row = { __line: r.line };
    const extra = [];
    r.cells.forEach((value, i) => {
      const name = names[i];
      if (name === undefined || name === "") {
        if (value.trim() !== "") extra.push(value);
        return;
      }
      if (!COLUMNS.includes(name)) {
        if (value.trim() !== "") unknownColumns[name] = (unknownColumns[name] || 0) + 1;
        return;
      }
      if (!(name in row)) row[name] = fromCell(unguard(value));
    });
    if (extra.length) row.__extra = extra;
    rows.push(row);
  }
  return { columns: names.filter((n) => n !== ""), rows, delimiter: parsed.delimiter, unknownColumns, unclosedQuote: parsed.unclosedQuote };
}

module.exports = { BOM, COLUMNS, decodeBytes, sniffDelimiter, parseCsv, toCell, fromCell, quoteCell, unguard, writeCsv, readTable, FORMULA_START };
