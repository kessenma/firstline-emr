// apps/mobile/src/utils/admin/pdfReport.ts
//
// PDF exports of the admin dashboard (admin parity M5c): a title, one or more tables and a few
// notes become an HTML page, which the native PDF maker (react-native-html-to-pdf, in
// ./sharePdfFile.ts) prints to a PDF offline. The file then leaves the app the same way as
// the CSV exports: the share sheet on an iPhone, a copy in Downloads on Android
// (./shareCsvFile.ts, saveCsvFile in ./medOrders.ts). Used by Medical Orders and Statistics.
//
// Pure: tested in __tests__/pdfReport.test.ts.

export type PdfCell = string | number | null | undefined;

export interface PdfTable {
  /** Shown above the table. */
  heading?: string;
  columns: readonly string[];
  rows: readonly (readonly PdfCell[])[];
  /** Columns (by index) that hold numbers: right-aligned. */
  numericColumns?: readonly number[];
  /** The one row shown when there are no rows. */
  emptyText?: string;
}

export interface PdfReport {
  title: string;
  /** File name without date or extension: `medical-orders`. */
  fileBase: string;
  madeAt: Date;
  tables: readonly PdfTable[];
  /** Short lines under the tables. */
  notes?: readonly string[];
  /** Wide tables: a landscape page. */
  landscape?: boolean;
}

/** US Letter in points, as the PDF maker expects. */
export const PDF_PAGE = { width: 612, height: 792 } as const;
/** Space around the page, in points (half an inch). */
export const PDF_MARGIN = 36;

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cellText(cell: PdfCell): string {
  if (cell === null || cell === undefined) return '';
  return typeof cell === 'number' ? String(cell) : cell;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * `2026-12-29 14:05` in the phone's time zone. Written out by hand, not with the device
 * locale (Hermes' locale formats differ by phone).
 */
export function madeAtText(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** The file's name without extension: `medical-orders-2026-12-29` (same date as the CSVs). */
export function pdfFileName(report: Pick<PdfReport, 'fileBase' | 'madeAt'>): string {
  return `${report.fileBase}-${report.madeAt.toISOString().slice(0, 10)}`;
}

/** Page size in points: portrait, or landscape for wide tables. */
export function pdfPageSize(report: Pick<PdfReport, 'landscape'>): { width: number; height: number } {
  return report.landscape
    ? { width: PDF_PAGE.height, height: PDF_PAGE.width }
    : { width: PDF_PAGE.width, height: PDF_PAGE.height };
}

const STYLE = `
@page { margin: ${PDF_MARGIN}pt; }
body { font-family: -apple-system, 'Helvetica Neue', Roboto, Arial, sans-serif; color: #111111;
  font-size: 10pt; line-height: 1.3; margin: 0; }
h1 { font-size: 16pt; margin: 0 0 4pt; }
.made { color: #444444; font-size: 9pt; margin: 0 0 10pt; }
h2 { font-size: 12pt; margin: 14pt 0 6pt; page-break-after: avoid; break-after: avoid; }
section { page-break-inside: avoid; break-inside: avoid; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 0.5pt solid #888888; padding: 3pt 5pt; text-align: start; vertical-align: top;
  overflow-wrap: break-word; }
th { background: #eeeeee; font-weight: 600; }
.num { text-align: end; white-space: nowrap; }
.empty { color: #444444; font-style: italic; }
.notes { margin: 14pt 0 0; padding: 0 0 0 14pt; font-size: 9pt; color: #333333; }
`;

function tableHtml(table: PdfTable): string {
  const numeric = new Set(table.numericColumns ?? []);
  const cls = (i: number) => (numeric.has(i) ? ' class="num"' : '');
  const head = table.columns.map((c, i) => `<th${cls(i)}>${escapeHtml(c)}</th>`).join('');
  const body =
    table.rows.length === 0
      ? `<tr><td class="empty" colspan="${table.columns.length}">${escapeHtml(table.emptyText ?? 'None')}</td></tr>`
      : table.rows
          .map(
            (row) =>
              `<tr>${table.columns
                .map((_, i) => `<td dir="auto"${cls(i)}>${escapeHtml(cellText(row[i]))}</td>`)
                .join('')}</tr>`,
          )
          .join('\n');
  const heading = table.heading ? `<h2>${escapeHtml(table.heading)}</h2>\n` : '';
  // A heading stays with its table; a table shorter than a page is not split.
  return `<section>\n${heading}<table>\n<thead><tr>${head}</tr></thead>\n<tbody>\n${body}\n</tbody>\n</table>\n</section>`;
}

/** The report as one HTML page for the PDF maker. Every text is escaped. */
export function pdfReportHtml(report: PdfReport): string {
  const notes =
    report.notes && report.notes.length > 0
      ? `<ul class="notes">${report.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>`
      : '';
  return [
    '<!DOCTYPE html>',
    '<html><head><meta charset="utf-8">',
    `<title>${escapeHtml(report.title)}</title>`,
    `<style>${STYLE}</style>`,
    '</head><body>',
    `<h1>${escapeHtml(report.title)}</h1>`,
    `<p class="made">Made on this phone on ${escapeHtml(madeAtText(report.madeAt))}</p>`,
    ...report.tables.map(tableHtml),
    notes,
    '</body></html>',
  ].join('\n');
}

export interface MakePdfInput {
  html: string;
  /** Without extension. */
  fileName: string;
  width: number;
  height: number;
  /** Points of space around the page (iOS; Android reads the page's own `@page` margin). */
  padding: number;
}

export interface SavePdfDeps {
  platform: string;
  /** Prints the HTML to a PDF file; resolves with the file's path. */
  makePdf: (input: MakePdfInput) => Promise<string>;
  removeFile: (path: string) => Promise<void>;
  /** iPhone: the share sheet with this file. */
  shareFile: (path: string) => Promise<void>;
  /** Android: copy the file into Downloads under this name. */
  saveToDownloads: (path: string, name: string) => Promise<void>;
}

/** How the PDF left the app: in the share sheet, or as a file in Downloads. */
export type SavePdfOutcome = 'shared' | 'downloads';

/**
 * Makes the PDF, then the share sheet with the file (iPhone) or a copy in Downloads (Android),
 * as the CSV exports do. The app's own copy is removed afterwards. A PDF that can't be made
 * or handed on is an error for the caller to show: there is no text fallback.
 */
export async function savePdfFile(report: PdfReport, deps: SavePdfDeps): Promise<SavePdfOutcome> {
  const fileName = pdfFileName(report);
  const path = await deps.makePdf({
    html: pdfReportHtml(report),
    fileName,
    ...pdfPageSize(report),
    padding: PDF_MARGIN,
  });
  try {
    if (deps.platform === 'ios') {
      await deps.shareFile(path);
      return 'shared';
    }
    await deps.saveToDownloads(path, `${fileName}.pdf`);
    return 'downloads';
  } finally {
    await deps.removeFile(path).catch(() => {});
  }
}
