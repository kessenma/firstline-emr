// apps/mobile/src/utils/admin/statisticsPdf.ts
//
// Admin › Statistics as a PDF (admin parity M5c): the numbers behind each card and chart of
// the screen (components/admin/sections/statistics/StatisticsView.tsx), one table per chart,
// every specialty (no top-N cut, as on the screen). Made and handed on by ./sharePdfFile.ts.
// No patient is named on it: the screen only counts.
// Pure: tested in __tests__/pdfExports.test.ts.

import type { SpecialtyBreakdownItem, StatisticsData } from '../../types/admin';
import { accountTypeWord } from '@firstline/shared/patient';
import { TRIAGE } from '@firstline/shared/user';
import { mergeSpecialties } from './statisticsCharts';
import { madeAtText, type PdfTable, type PdfReport } from './pdfReport';

export interface StatisticsPdfInput {
  statistics: StatisticsData;
  /** Patient specialties as the screen has them (local rows, or the server's when they fail). */
  patientSpecialties: readonly SpecialtyBreakdownItem[];
  madeAt: Date;
}

const COUNT = [1] as const;

function byCount(items: readonly SpecialtyBreakdownItem[]): SpecialtyBreakdownItem[] {
  return items.filter((i) => i.count > 0).sort((a, b) => b.count - a.count);
}

function updatedText(lastUpdated: string | Date): string {
  const d = lastUpdated instanceof Date ? lastUpdated : new Date(lastUpdated);
  return Number.isNaN(d.getTime()) ? 'unknown' : madeAtText(d);
}

/** The Statistics PDF: summary, each chart's numbers, and the activity metrics. */
export function statisticsPdfReport({ statistics, patientSpecialties, madeAt }: StatisticsPdfInput): PdfReport {
  const u = statistics.userCounts;
  const a = statistics.activityMetrics;
  const clinicians = byCount(statistics.specialtyBreakdown);
  const patients = byCount(patientSpecialties);

  const tables: PdfTable[] = [
    {
      heading: 'Summary',
      columns: ['Measure', 'Count'],
      numericColumns: COUNT,
      rows: [
        ['Total Users', u.totalUsers],
        ['Existing', u.existingUsers],
        ['Denied', u.deniedUsers],
        ['Admins', u.adminUsers],
      ],
    },
    {
      heading: 'User Distribution',
      columns: ['Users', 'Count'],
      numericColumns: COUNT,
      rows: [
        ['Existing', u.existingUsers],
        ['New', u.newSignups],
        ['Denied', u.deniedUsers],
        ['Admins', u.adminUsers],
      ],
    },
    {
      heading: 'Account Type Distribution',
      columns: ['Account type', 'Count'],
      numericColumns: COUNT,
      rows: [
        ['Clinicians', u.doctorCount],
        // The chart's label, read through the shared word (not a stored value).
        [accountTypeWord(TRIAGE), u.triageCount],
      ],
    },
    {
      heading: 'Top 5 Clinician Specialties',
      columns: ['Specialty', 'Clinicians'],
      numericColumns: COUNT,
      rows: clinicians.slice(0, 5).map((s) => [s.specialty, s.count]),
      emptyText: 'No clinician specialties',
    },
    {
      heading: 'Clinician vs Patient Specialty Comparison',
      columns: ['Specialty', 'Clinicians', 'Patients'],
      numericColumns: [1, 2],
      rows: mergeSpecialties(clinicians, patients).map((r) => [r.specialty, r.clinicians, r.patients]),
      emptyText: 'No comparison data',
    },
    {
      heading: 'Clinician Specialty Spread',
      columns: ['Specialty', 'Clinicians'],
      numericColumns: COUNT,
      rows: clinicians.map((s) => [s.specialty, s.count]),
      emptyText: 'No clinician specialties',
    },
    {
      heading: 'Patient Specialty Spread',
      columns: ['Specialty', 'Patients'],
      numericColumns: COUNT,
      rows: patients.map((s) => [s.specialty, s.count]),
      emptyText: 'No patient specialties',
    },
    {
      heading: 'Activity Metrics',
      columns: ['Measure', 'Count'],
      numericColumns: COUNT,
      rows: [
        ['Medical Orders', a.medicalOrdersCount],
        ['Notifications Sent', a.notificationsCount],
        ['Last Week Signups', a.lastWeekSignups ?? 'Unknown'],
        ['Last Month Signups', a.lastMonthSignups ?? 'Unknown'],
      ],
    },
  ];

  return {
    title: 'Statistics',
    fileBase: 'statistics',
    madeAt,
    tables,
    notes: [
      `Statistics updated ${updatedText(statistics.lastUpdated)}.`,
      'The numbers the Statistics screen showed when this file was made.',
    ],
  };
}
