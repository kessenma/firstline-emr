// The admin PDF helper (admin parity M5c): title, tables and notes become one escaped HTML
// page, named and sized for the PDF maker, and the file leaves the app like the CSVs do.
import {
  PDF_MARGIN,
  escapeHtml,
  madeAtText,
  pdfFileName,
  pdfPageSize,
  pdfReportHtml,
  savePdfFile,
  type PdfReport,
  type SavePdfDeps,
} from '../pdfReport';

const MADE_AT = new Date(2026, 11, 29, 9, 5);

const REPORT: PdfReport = {
  title: 'Medical <Orders>',
  fileBase: 'medical-orders',
  madeAt: MADE_AT,
  tables: [
    {
      heading: 'Orders & lines',
      columns: ['Patient', 'Quantity'],
      numericColumns: [1],
      rows: [
        ['<script>alert(1)</script>', 21],
        ['ليلى بركات', null],
      ],
    },
    { heading: 'Nothing here', columns: ['A', 'B'], rows: [], emptyText: 'No rows' },
  ],
  notes: ['Shown by "initials"'],
};

function fakeDeps(platform: string, overrides: Partial<SavePdfDeps> = {}) {
  const calls: string[] = [];
  const deps: SavePdfDeps = {
    platform,
    makePdf: jest.fn(async (input) => {
      calls.push(`make:${input.fileName}`);
      return `/tmp/${input.fileName}.pdf`;
    }),
    removeFile: jest.fn(async (p) => {
      calls.push(`remove:${p}`);
    }),
    shareFile: jest.fn(async (p) => {
      calls.push(`share:${p}`);
    }),
    saveToDownloads: jest.fn(async (p, name) => {
      calls.push(`downloads:${p}:${name}`);
    }),
    ...overrides,
  };
  return { deps, calls };
}

describe('pdfReportHtml', () => {
  const html = pdfReportHtml(REPORT);

  it('escapes every text, so a name or note can never become markup', () => {
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('<h1>Medical &lt;Orders&gt;</h1>');
    expect(html).toContain('<h2>Orders &amp; lines</h2>');
    expect(html).toContain('<li>Shown by &quot;initials&quot;</li>');
    expect(escapeHtml(`a'b`)).toBe('a&#39;b');
  });

  it('writes a header row and one row per line, numbers right-aligned, empty cells blank', () => {
    expect(html).toContain('<th>Patient</th><th class="num">Quantity</th>');
    expect(html).toContain('<td dir="auto" class="num">21</td>');
    expect(html).toContain('<td dir="auto">ليلى بركات</td><td dir="auto" class="num"></td>');
  });

  it('says so in one row when a table has no rows', () => {
    expect(html).toContain('<td class="empty" colspan="2">No rows</td>');
  });

  it('keeps each heading with its table, and words whole (page breaks seen on the simulator)', () => {
    expect(html.match(/<section>\n<h2>/g)).toHaveLength(2);
    expect(html).toContain('section { page-break-inside: avoid;');
    expect(html).toContain('overflow-wrap: break-word;');
    expect(html).not.toContain('overflow-wrap: anywhere');
  });

  it('says when the file was made, without the device locale', () => {
    expect(madeAtText(MADE_AT)).toBe('2026-12-29 09:05');
    expect(html).toContain('Made on this phone on 2026-12-29 09:05');
    expect(html).toContain('<meta charset="utf-8">');
  });
});

describe('file name and page', () => {
  it('names the file like the CSV export, by date', () => {
    expect(pdfFileName({ fileBase: 'statistics', madeAt: new Date('2026-12-29T12:00:00Z') })).toBe(
      'statistics-2026-12-29',
    );
  });

  it('uses Letter in points, turned for wide tables', () => {
    expect(pdfPageSize({})).toEqual({ width: 612, height: 792 });
    expect(pdfPageSize({ landscape: true })).toEqual({ width: 792, height: 612 });
  });
});

describe('savePdfFile', () => {
  it('iPhone: makes the PDF, opens the share sheet with it, then removes the app copy', async () => {
    const { deps, calls } = fakeDeps('ios');
    const report = { ...REPORT, madeAt: new Date('2026-12-29T12:00:00Z'), landscape: true };
    await expect(savePdfFile(report, deps)).resolves.toBe('shared');
    expect(deps.makePdf).toHaveBeenCalledWith({
      html: pdfReportHtml(report),
      fileName: 'medical-orders-2026-12-29',
      width: 792,
      height: 612,
      padding: PDF_MARGIN,
    });
    expect(calls).toEqual([
      'make:medical-orders-2026-12-29',
      'share:/tmp/medical-orders-2026-12-29.pdf',
      'remove:/tmp/medical-orders-2026-12-29.pdf',
    ]);
  });

  it('Android: copies the PDF into Downloads under its name, then removes the app copy', async () => {
    const { deps, calls } = fakeDeps('android');
    const report = { ...REPORT, madeAt: new Date('2026-12-29T12:00:00Z') };
    await expect(savePdfFile(report, deps)).resolves.toBe('downloads');
    expect(calls).toEqual([
      'make:medical-orders-2026-12-29',
      'downloads:/tmp/medical-orders-2026-12-29.pdf:medical-orders-2026-12-29.pdf',
      'remove:/tmp/medical-orders-2026-12-29.pdf',
    ]);
    expect(deps.shareFile).not.toHaveBeenCalled();
  });

  it('a PDF that could not be made is an error, with nothing shared or left to remove', async () => {
    const { deps } = fakeDeps('ios', { makePdf: jest.fn().mockRejectedValue(new Error('no web view')) });
    await expect(savePdfFile(REPORT, deps)).rejects.toThrow('no web view');
    expect(deps.shareFile).not.toHaveBeenCalled();
    expect(deps.removeFile).not.toHaveBeenCalled();
  });

  it('removes the app copy even when handing it on fails', async () => {
    const { deps } = fakeDeps('android', {
      saveToDownloads: jest.fn().mockRejectedValue(new Error('media store')),
    });
    await expect(savePdfFile(REPORT, deps)).rejects.toThrow('media store');
    expect(deps.removeFile).toHaveBeenCalledTimes(1);
  });

  it('a copy that could not be removed does not turn a shared file into an error', async () => {
    const { deps } = fakeDeps('ios', { removeFile: jest.fn().mockRejectedValue(new Error('gone')) });
    await expect(savePdfFile(REPORT, deps)).resolves.toBe('shared');
  });
});
