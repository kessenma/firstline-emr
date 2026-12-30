// The two admin PDFs (admin parity M5c): Medical Orders with the CSV's columns and lines,
// patient names following the screen protection (D11), and Statistics with each chart's
// numbers.
import {
  MED_ORDERS_CSV_HEADER,
  PDF_INITIALS_NOTE,
  medOrdersCsv,
  medOrdersExportRows,
  medOrdersPdfReport,
  nameInitials,
  type AdminMedOrder,
} from '../medOrders';
import { statisticsPdfReport } from '../statisticsPdf';
import { pdfReportHtml } from '../pdfReport';
import { pdfShowsInitials } from '../../patientNameScreens';
import type { StatisticsData } from '../../../types/admin';

// Low-entropy ids on purpose (secret scanners).
const ORDER_A = '11111111-2222-4333-8444-555555555555';
const ORDER_B = '11111111-2222-4333-8444-666666666666';

const ORDERS: AdminMedOrder[] = [
  {
    id: ORDER_A,
    patientId: 'p1',
    patientName: 'Layla Barakat',
    prescribingDr: 'Omar Haddad',
    orderDate: '2026-12-13T11:46:22.995Z',
    medications: [
      { diagnosis: 'Infection', medication: 'Amoxicillin', dosage: '500 mg', frequency: 'TID', quantity: '21' },
      { diagnosis: 'Pain', medication: 'Paracetamol, oral', dosage: '1 g', frequency: 'QID', quantity: '20' },
    ],
  },
  {
    id: ORDER_B,
    patientId: 'gone',
    patientName: '',
    prescribingDr: 'Sara Khalil',
    orderDate: null,
    medications: [],
  },
];

const MADE_AT = new Date('2026-12-29T12:00:00Z');

describe('Medical Orders PDF', () => {
  it('has the CSV columns and, with names shown, exactly the CSV lines', () => {
    const report = medOrdersPdfReport(ORDERS, { madeAt: MADE_AT, namesAsInitials: false });
    expect(report.tables).toHaveLength(1);
    const [table] = report.tables;
    expect(table.columns).toEqual([...MED_ORDERS_CSV_HEADER]);
    expect(table.rows).toEqual(medOrdersExportRows(ORDERS));
    // The CSV is built from the same lines.
    const csvLines = medOrdersCsv(ORDERS).trim().split('\r\n');
    expect(csvLines).toHaveLength(1 + table.rows.length);
    expect(table.rows[0]).toEqual(['2026-12-13', 'Layla Barakat', 'Omar Haddad', 'Amoxicillin', '500 mg', 'TID', '21', 'Infection', ORDER_A]);
    expect(table.rows[2]).toEqual(['', '', 'Sara Khalil', '', '', '', '', '', ORDER_B]);
    expect(report).toMatchObject({ title: 'Medical Orders', fileBase: 'medical-orders', landscape: true });
    expect(report.notes).toEqual(['2 orders, 3 lines (one line per medication).']);
  });

  it('shows initials, never the names, while the organisation keeps names out of screenshots', () => {
    const report = medOrdersPdfReport(ORDERS, { madeAt: MADE_AT, namesAsInitials: true });
    expect(report.tables[0].rows.map((r) => r[1])).toEqual(['LB', 'LB', '']);
    const html = pdfReportHtml(report);
    expect(html).not.toContain('Layla');
    expect(html).not.toContain('Barakat');
    expect(report.notes).toContain(PDF_INITIALS_NOTE);
    // Everything else on the line stays.
    expect(report.tables[0].rows[0].slice(2)).toEqual(medOrdersExportRows(ORDERS)[0].slice(2));
  });

  it('says when the list was filtered by a search', () => {
    const report = medOrdersPdfReport(ORDERS.slice(0, 1), {
      madeAt: MADE_AT,
      namesAsInitials: false,
      searchQuery: ' amox ',
    });
    expect(report.notes).toEqual([
      '1 order, 2 lines (one line per medication).',
      'Only orders matching the search "amox".',
    ]);
  });

  it('leaves the search text out while names are protected (it may be a name)', () => {
    const report = medOrdersPdfReport(ORDERS.slice(0, 1), {
      madeAt: MADE_AT,
      namesAsInitials: true,
      searchQuery: 'barakat',
    });
    expect(report.notes).toEqual([
      '1 order, 2 lines (one line per medication).',
      'Only orders matching the search on the screen.',
      PDF_INITIALS_NOTE,
    ]);
    expect(pdfReportHtml(report).toLowerCase()).not.toContain('barakat');
  });

  it('follows the organisation setting: initials while it blocks screenshots, names when off', () => {
    expect(pdfShowsInitials(true)).toBe(true);
    expect(pdfShowsInitials(false)).toBe(false);
  });

  it('takes initials from the first and last name, in any script', () => {
    expect(nameInitials('Layla Barakat')).toBe('LB');
    expect(nameInitials('  Omar  bin  Haddad ')).toBe('OH');
    expect(nameInitials('Rania')).toBe('R');
    expect(nameInitials('ليلى بركات')).toBe('لب');
    expect(nameInitials('')).toBe('');
  });
});

const STATS: StatisticsData = {
  userCounts: {
    totalUsers: 12,
    newSignups: 3,
    existingUsers: 12,
    deniedUsers: 1,
    adminUsers: 2,
    doctorCount: 9,
    triageCount: 3,
  },
  specialtyBreakdown: [
    { specialty: 'Orthopedics', count: 2 },
    { specialty: 'General Surgery', count: 5 },
    { specialty: 'Empty', count: 0 },
    { specialty: 'ENT', count: 1 },
    { specialty: 'Plastics', count: 1 },
    { specialty: 'Urology', count: 1 },
    { specialty: 'Neurosurgery', count: 1 },
  ],
  activityMetrics: {
    medicalOrdersCount: 7,
    notificationsCount: 40,
    lastWeekSignups: 2,
    lastMonthSignups: null,
  },
  lastUpdated: '2026-12-29T09:05:00',
};

const PATIENT_SPECIALTIES = [
  { specialty: 'General Surgery', count: 30 },
  { specialty: 'Pediatrics', count: 4 },
];

describe('Statistics PDF', () => {
  const report = statisticsPdfReport({ statistics: STATS, patientSpecialties: PATIENT_SPECIALTIES, madeAt: MADE_AT });
  const table = (heading: string) => {
    const t = report.tables.find((x) => x.heading === heading);
    if (!t) throw new Error(`no table ${heading}`);
    return t;
  };

  it('has one table per card group and chart of the screen', () => {
    expect(report.tables.map((t) => t.heading)).toEqual([
      'Summary',
      'User Distribution',
      'Account Type Distribution',
      'Top 5 Clinician Specialties',
      'Clinician vs Patient Specialty Comparison',
      'Clinician Specialty Spread',
      'Patient Specialty Spread',
      'Activity Metrics',
    ]);
    expect(report).toMatchObject({ title: 'Statistics', fileBase: 'statistics' });
    expect(report.landscape).toBeFalsy();
  });

  it('carries the counts of the cards and the two user charts', () => {
    expect(table('Summary').rows).toEqual([
      ['Total Users', 12],
      ['Existing', 12],
      ['Denied', 1],
      ['Admins', 2],
    ]);
    expect(table('User Distribution').rows).toEqual([
      ['Existing', 12],
      ['New', 3],
      ['Denied', 1],
      ['Admins', 2],
    ]);
    expect(table('Account Type Distribution').rows).toEqual([
      ['Clinicians', 9],
      ['Triage', 3],
    ]);
  });

  it('lists every specialty above 0, largest first, and the top 5 like the pie chart', () => {
    const spread = table('Clinician Specialty Spread').rows;
    expect(spread[0]).toEqual(['General Surgery', 5]);
    expect(spread).toHaveLength(6);
    expect(spread.map((r) => r[0])).not.toContain('Empty');
    expect(table('Top 5 Clinician Specialties').rows).toEqual(spread.slice(0, 5));
    expect(table('Patient Specialty Spread').rows).toEqual([
      ['General Surgery', 30],
      ['Pediatrics', 4],
    ]);
  });

  it('compares clinicians and patients per specialty as the web merges them', () => {
    const rows = table('Clinician vs Patient Specialty Comparison').rows;
    expect(rows[0]).toEqual(['General Surgery', 5, 30]);
    expect(rows).toContainEqual(['ENT', 1, 0]);
    expect(rows[rows.length - 1]).toEqual(['Pediatrics', 0, 4]);
  });

  it('says Unknown for a metric the phone does not know', () => {
    expect(table('Activity Metrics').rows).toEqual([
      ['Medical Orders', 7],
      ['Notifications Sent', 40],
      ['Last Week Signups', 2],
      ['Last Month Signups', 'Unknown'],
    ]);
    expect(report.notes?.[0]).toBe('Statistics updated 2026-12-29 09:05.');
  });

  it('writes an empty row instead of an empty table when there are no specialties', () => {
    const empty = statisticsPdfReport({
      statistics: { ...STATS, specialtyBreakdown: [] },
      patientSpecialties: [],
      madeAt: MADE_AT,
    });
    const html = pdfReportHtml(empty);
    expect(html).toContain('No clinician specialties');
    expect(html).toContain('No patient specialties');
    expect(html).toContain('No comparison data');
  });
});
