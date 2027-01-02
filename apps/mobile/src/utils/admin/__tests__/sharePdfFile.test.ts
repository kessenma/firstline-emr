// sharePdfFile: the native half of the admin PDF exports. The PDF maker
// (react-native-html-to-pdf, __mocks__/react-native-html-to-pdf.js), the file system and the
// media store are mocked; what is checked is what the app asks of them.
import { Alert, Platform, Share } from 'react-native';
import { generatePDF } from 'react-native-html-to-pdf';
import { unlink } from '@dr.pogodin/react-native-fs';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { PDF_EXPORT_FOLDER, sharePdfReport } from '../sharePdfFile';
import type { PdfReport } from '../pdfReport';

jest.mock('@dr.pogodin/react-native-fs', () => ({
  TemporaryDirectoryPath: '/tmp/app',
  writeFile: jest.fn(() => Promise.resolve()),
  unlink: jest.fn(() => Promise.resolve()),
}));

jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: { MediaCollection: { copyToMediaStore: jest.fn(() => Promise.resolve('content://x')) } },
}));

const REPORT: PdfReport = {
  title: 'Statistics',
  fileBase: 'statistics',
  madeAt: new Date('2026-12-29T12:00:00Z'),
  tables: [{ heading: 'Summary', columns: ['Measure', 'Count'], rows: [['Total Users', 12]] }],
  notes: ['A note'],
};

const make = generatePDF as unknown as jest.Mock;
const remove = unlink as unknown as jest.Mock;
const toMediaStore = ReactNativeBlobUtil.MediaCollection.copyToMediaStore as unknown as jest.Mock;

function onPlatform(os: 'ios' | 'android') {
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
}

describe('sharePdfReport', () => {
  const originalOS = Platform.OS;
  let share: jest.SpyInstance;
  let alert: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    share.mockRestore();
    alert.mockRestore();
  });

  it('asks the native maker for a white Letter page from the report HTML, named by date', async () => {
    onPlatform('ios');
    await sharePdfReport(REPORT);
    expect(make).toHaveBeenCalledTimes(1);
    const options = make.mock.calls[0][0];
    expect(options).toMatchObject({
      fileName: 'statistics-2026-12-29',
      width: 612,
      height: 792,
      padding: 36,
      bgColor: '#ffffff',
      directory: PDF_EXPORT_FOLDER,
      shouldPrintBackgrounds: true,
    });
    expect(options.html).toContain('<h1>Statistics</h1>');
    expect(options.html).toContain('<td dir="auto">Total Users</td><td dir="auto">12</td>');
  });

  it('iPhone: the share sheet gets the PDF file, and the app copy is removed afterwards', async () => {
    onPlatform('ios');
    await sharePdfReport(REPORT);
    const path = '/tmp/app/pdf-exports/statistics-2026-12-29.pdf';
    expect(share).toHaveBeenCalledWith({ url: `file://${path}` });
    expect(remove).toHaveBeenCalledWith(path);
    expect(share.mock.invocationCallOrder[0]).toBeLessThan(remove.mock.invocationCallOrder[0]);
    expect(toMediaStore).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it('Android: the PDF goes into Downloads as a PDF and the person is told where it is', async () => {
    onPlatform('android');
    await sharePdfReport(REPORT);
    const path = '/tmp/app/pdf-exports/statistics-2026-12-29.pdf';
    expect(toMediaStore).toHaveBeenCalledWith(
      { name: 'statistics-2026-12-29.pdf', parentFolder: '', mimeType: 'application/pdf' },
      'Download',
      path,
    );
    expect(remove).toHaveBeenCalledWith(path);
    expect(share).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith('Exported', 'The PDF file is in Downloads.');
  });

  it('accepts a file:// path from the maker', async () => {
    onPlatform('ios');
    make.mockResolvedValueOnce({ filePath: 'file:///tmp/app/x.pdf', numberOfPages: 1 });
    await sharePdfReport(REPORT);
    expect(share).toHaveBeenCalledWith({ url: 'file:///tmp/app/x.pdf' });
    expect(remove).toHaveBeenCalledWith('/tmp/app/x.pdf');
  });

  it('passes the maker failure on to the caller, with nothing shared', async () => {
    onPlatform('ios');
    make.mockRejectedValueOnce(new Error('print failed'));
    await expect(sharePdfReport(REPORT)).rejects.toThrow('print failed');
    expect(share).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
});
