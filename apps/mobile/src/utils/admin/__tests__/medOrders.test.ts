// utils/admin/medOrders: rows into orders, the CSV, and the steps that hand the file over.
import {
  medOrderFromRow,
  medOrdersCsv,
  medOrdersCsvFileName,
  parseMedications,
  saveCsvFile,
  type SaveCsvDeps,
} from '../medOrders';

const ID = '11111111-2222-4333-8444-555555555555';

describe('parseMedications', () => {
  it('reads the JSON list and drops what is not an item', () => {
    expect(
      parseMedications('[{"medication":" Ibuprofen ","dosage":"400 mg","quantity":30},null,"x"]'),
    ).toEqual([{ diagnosis: '', medication: 'Ibuprofen', dosage: '400 mg', frequency: '', quantity: '30' }]);
  });

  it('gives an empty list for missing or malformed text', () => {
    expect(parseMedications(null)).toEqual([]);
    expect(parseMedications('{oops')).toEqual([]);
    expect(parseMedications('{"medication":"x"}')).toEqual([]);
  });
});

describe('medOrdersCsv', () => {
  const order = medOrderFromRow({
    id: ID,
    patient_id: 'p',
    prescriber_name: '=HYPERLINK("x")',
    order_date: '2026-12-13T23:30:00Z',
    medications: null,
    patient_first_name: 'Rania',
    patient_last_name: null,
  });

  it('keeps an order without medications as one line', () => {
    const lines = medOrdersCsv([order]).trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1].startsWith('2026-12-13,Rania,')).toBe(true);
  });

  it('never writes a cell a spreadsheet would run as a formula', () => {
    expect(medOrdersCsv([order])).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('names the file by day', () => {
    expect(medOrdersCsvFileName(new Date('2026-12-29T10:00:00Z'))).toBe('medical-orders-2026-12-29.csv');
  });
});

describe('saveCsvFile', () => {
  function deps(platform: string, overrides: Partial<SaveCsvDeps> = {}): SaveCsvDeps {
    return {
      platform,
      tempDir: '/tmp/x/',
      writeFile: jest.fn(() => Promise.resolve()),
      removeFile: jest.fn(() => Promise.resolve()),
      shareFile: jest.fn(() => Promise.resolve()),
      saveToDownloads: jest.fn(() => Promise.resolve()),
      shareText: jest.fn(() => Promise.resolve()),
      ...overrides,
    };
  }

  it('shares the file on an iPhone and removes it afterwards', async () => {
    const d = deps('ios');
    await expect(saveCsvFile('a.csv', 'x\r\n', d)).resolves.toBe('shared');
    expect(d.shareFile).toHaveBeenCalledWith('/tmp/x/a.csv');
    expect(d.removeFile).toHaveBeenCalledWith('/tmp/x/a.csv');
  });

  it('copies the file into Downloads on Android', async () => {
    const d = deps('android');
    await expect(saveCsvFile('a.csv', 'x\r\n', d)).resolves.toBe('downloads');
    expect(d.saveToDownloads).toHaveBeenCalledWith('/tmp/x/a.csv', 'a.csv');
  });

  it('falls back to sharing the text', async () => {
    const d = deps('android', { saveToDownloads: jest.fn(() => Promise.reject(new Error('no'))) });
    await expect(saveCsvFile('a.csv', 'x\r\n', d)).resolves.toBe('text');
    expect(d.shareText).toHaveBeenCalledWith('x\r\n');
  });
});
