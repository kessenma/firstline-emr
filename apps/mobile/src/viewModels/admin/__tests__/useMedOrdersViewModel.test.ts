// useMedOrdersViewModel: Medical Orders reads `med_orders` with the columns an admin's phone
// receives (it read a `medical_orders` table that doesn't exist, so the section always failed),
// and its export writes a real CSV and hands it to the share sheet (it only said "exported").
import fs from 'fs';
import path from 'path';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Alert, Platform, Share } from 'react-native';

const mockQuery = jest.fn();
jest.mock('../../../services/powersync/PowerSyncService', () => ({
  powerSyncService: { query: (...args: unknown[]) => mockQuery(...args) },
}));

jest.mock('@dr.pogodin/react-native-fs', () => ({
  TemporaryDirectoryPath: '/tmp/app',
  writeFile: jest.fn(() => Promise.resolve()),
  unlink: jest.fn(() => Promise.resolve()),
}));

jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: { MediaCollection: { copyToMediaStore: jest.fn(() => Promise.resolve('content://x')) } },
}));

import { useMedOrdersViewModel } from '../useMedOrdersViewModel';
import { writeFile } from '@dr.pogodin/react-native-fs';
// The PDF maker's jest stand-in: __mocks__/react-native-html-to-pdf.js.
import { generatePDF } from 'react-native-html-to-pdf';

jest.setTimeout(30_000);

// Low-entropy ids on purpose (secret scanners).
const ORDER_A = '11111111-2222-4333-8444-555555555555';
const ORDER_B = '11111111-2222-4333-8444-666666666666';
const PATIENT = '22222222-2222-4333-8444-555555555555';

const ROWS = [
  {
    id: ORDER_A,
    patient_id: PATIENT,
    prescriber_name: 'Omar Haddad',
    order_date: '2026-12-13 11:46:22.995Z',
    medications: JSON.stringify([
      { _id: 'm1', diagnosis: 'Infection', medication: 'Amoxicillin', dosage: '500 mg', frequency: 'TID', quantity: '21' },
      { _id: 'm2', diagnosis: 'Pain', medication: 'Paracetamol, oral', dosage: '1 g', frequency: 'QID', quantity: '20' },
    ]),
    patient_first_name: 'Layla',
    patient_last_name: 'Barakat',
  },
  {
    id: ORDER_B,
    patient_id: 'gone',
    prescriber_name: 'Sara Khalil',
    order_date: '2026-11-01 08:00:00Z',
    medications: 'not json',
    patient_first_name: null,
    patient_last_name: null,
  },
];

async function loaded() {
  const hook = renderHook(() => useMedOrdersViewModel());
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false), { timeout: 5000 });
  return hook;
}

describe('useMedOrdersViewModel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockQuery.mockResolvedValue(ROWS);
  });

  it('reads med_orders, naming only columns the client schema has and the sync rules send', async () => {
    const hook = await loaded();
    expect(hook.result.current.error).toBeNull();
    const sql = String(mockQuery.mock.calls[0][0]);
    expect(sql).toMatch(/FROM med_orders mo/);
    expect(sql).not.toMatch(/medical_orders|doctor_id|ordered_at|mo\.\*/);

    // Every med_orders column it names is in the medication_orders bucket.
    const rules = fs.readFileSync(
      path.join(__dirname, '../../../../../powersync-server/config/sync-rules.yaml'),
      'utf8',
    );
    const synced = /SELECT ([^\n]+)\n\s+FROM med_orders\n\s+WHERE bucket\.orders_id/.exec(rules);
    expect(synced).not.toBeNull();
    const columns = synced![1].split(',').map((c) => c.trim());
    const named = Array.from(sql.matchAll(/\bmo\.([a-z_]+)/g), (m) => m[1]);
    expect(named.filter((c) => !columns.includes(c))).toEqual([]);
  });

  it('shows patient, prescriber, date and medications from the rows', async () => {
    const hook = await loaded();
    const [a, b] = hook.result.current.orders;
    expect(a).toMatchObject({
      id: ORDER_A,
      patientName: 'Layla Barakat',
      prescribingDr: 'Omar Haddad',
      orderDate: '2026-12-13T11:46:22.995Z',
    });
    expect(a.medications.map((m) => m.medication)).toEqual(['Amoxicillin', 'Paracetamol, oral']);
    expect(b.patientName).toBe('');
    expect(b.medications).toEqual([]);
    expect(hook.result.current.totalCount).toBe(2);
  });

  it('searches by patient, prescriber and medication', async () => {
    const hook = await loaded();
    act(() => hook.result.current.setSearchQuery('amox'));
    expect(hook.result.current.filteredOrders.map((o) => o.id)).toEqual([ORDER_A]);
    act(() => hook.result.current.setSearchQuery('khalil'));
    expect(hook.result.current.filteredOrders.map((o) => o.id)).toEqual([ORDER_B]);
  });

  it('shows the database error instead of an empty list', async () => {
    mockQuery.mockRejectedValueOnce(new Error('no such table: med_orders'));
    const hook = await loaded();
    expect(hook.result.current.error).toBe('no such table: med_orders');
  });

  it('exports the listed orders as a CSV file with dates and medications', async () => {
    const original = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    try {
      const hook = await loaded();
      act(() => hook.result.current.setSearchQuery('layla'));
      await act(async () => {
        await hook.result.current.exportOrders();
      });
      const write = writeFile as unknown as jest.Mock;
      expect(write).toHaveBeenCalledTimes(1);
      const [filePath, csv] = write.mock.calls[0];
      expect(filePath).toMatch(/^\/tmp\/app\/medical-orders-\d{4}-\d{2}-\d{2}\.csv$/);
      const lines = String(csv).trim().split('\r\n');
      expect(lines[0]).toBe('Order date,Patient,Prescribed by,Medication,Dosage,Frequency,Quantity,Diagnosis,Order ID');
      expect(lines.slice(1)).toEqual([
        `2026-12-13,Layla Barakat,Omar Haddad,Amoxicillin,500 mg,TID,21,Infection,${ORDER_A}`,
        `2026-12-13,Layla Barakat,Omar Haddad,"Paracetamol, oral",1 g,QID,20,Pain,${ORDER_A}`,
      ]);
      expect(share).toHaveBeenCalledWith({ url: `file://${filePath}` });
    } finally {
      share.mockRestore();
      Object.defineProperty(Platform, 'OS', { value: original, configurable: true });
    }
  });

  it('exports one order from its details', async () => {
    const original = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    try {
      const hook = await loaded();
      await act(async () => {
        await hook.result.current.exportOrder(ORDER_B);
      });
      const csv = String((writeFile as unknown as jest.Mock).mock.calls[0][1]);
      expect(csv.trim().split('\r\n').slice(1)).toEqual([`2026-11-01,,Sara Khalil,,,,,,${ORDER_B}`]);
    } finally {
      share.mockRestore();
      Object.defineProperty(Platform, 'OS', { value: original, configurable: true });
    }
  });

  it('exports the listed orders as a PDF, patients by initials when names are protected', async () => {
    const original = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const make = generatePDF as unknown as jest.Mock;
    make.mockClear();
    try {
      const hook = await loaded();
      act(() => hook.result.current.setSearchQuery('layla'));
      await act(async () => {
        await hook.result.current.exportPdf(true);
      });
      expect(make).toHaveBeenCalledTimes(1);
      const options = make.mock.calls[0][0];
      expect(options.fileName).toMatch(/^medical-orders-\d{4}-\d{2}-\d{2}$/);
      expect(options).toMatchObject({ width: 792, height: 612 });
      expect(options.html).toContain('<th>Order ID</th>');
      expect(options.html).toContain('<td dir="auto">LB</td>');
      expect(options.html).toContain('Amoxicillin');
      expect(options.html).not.toContain('Barakat');
      expect(options.html.toLowerCase()).not.toContain('layla');
      expect(options.html).not.toContain('Sara Khalil');
      expect(share).toHaveBeenCalledWith({ url: expect.stringMatching(/^file:\/\/.*\.pdf$/) });
      expect(hook.result.current.isExporting).toBe(false);

      make.mockClear();
      await act(async () => {
        await hook.result.current.exportPdf(false);
      });
      expect(make.mock.calls[0][0].html).toContain('<td dir="auto">Layla Barakat</td>');
    } finally {
      share.mockRestore();
      Object.defineProperty(Platform, 'OS', { value: original, configurable: true });
    }
  });

  it('says so when the PDF cannot be made', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const make = generatePDF as unknown as jest.Mock;
    make.mockRejectedValueOnce(new Error('print failed'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const hook = await loaded();
      await act(async () => {
        await hook.result.current.exportPdf(true);
      });
      expect(alert).toHaveBeenCalledWith('Export failed', 'The PDF file could not be made.');
      expect(hook.result.current.isExporting).toBe(false);
    } finally {
      alert.mockRestore();
      error.mockRestore();
    }
  });
});
