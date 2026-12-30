// apps/mobile/src/utils/admin/statisticsCharts.ts
//
// Admin › Statistics on the phone: the specialty charts' data, with EVERY specialty (the
// screen used to cut to the top 10 and top 8) and the web's spread view (a wider chart with
// fuller labels, scrolled sideways). Same merge as the web's comparison chart
// (sections/staistics/views/SpecialtySpreadComparisonView.tsx): clinician specialties in their
// order, then patient-only ones.

import type { SpecialtyBreakdownItem } from '../../types/admin';

export interface SpecialtyComparisonRow {
  specialty: string;
  clinicians: number;
  patients: number;
}

/** The web's merge: every clinician specialty with its patient count, then patient-only ones. */
export function mergeSpecialties(
  clinicians: readonly SpecialtyBreakdownItem[],
  patients: readonly SpecialtyBreakdownItem[],
): SpecialtyComparisonRow[] {
  const rows: SpecialtyComparisonRow[] = clinicians.map(c => ({
    specialty: c.specialty,
    clinicians: c.count,
    patients: patients.find(p => p.specialty === c.specialty)?.count ?? 0,
  }));
  for (const p of patients) {
    if (!rows.some(r => r.specialty === p.specialty)) {
      rows.push({ specialty: p.specialty, clinicians: 0, patients: p.count });
    }
  }
  return rows;
}

/** Points per specialty on the chart: tight by default, wide in the spread view. */
const POINT_WIDTH = { compact: 44, spread: 110 } as const;
/** Label length before it is shortened: short by default, fuller in the spread view. */
const LABEL_CHARS = { compact: 6, spread: 16 } as const;

export function chartLabel(specialty: string, spread: boolean): string {
  const max = spread ? LABEL_CHARS.spread : LABEL_CHARS.compact;
  return specialty.length > max ? `${specialty.slice(0, max)}…` : specialty;
}

/** Chart width for n specialties: at least the screen's chart width, wider as they grow. */
export function chartWidth(count: number, minWidth: number, spread: boolean): number {
  return Math.max(minWidth, count * (spread ? POINT_WIDTH.spread : POINT_WIDTH.compact));
}

/** Bar chart data for one list, every specialty with a count above 0. */
export function specialtyBarData(items: readonly SpecialtyBreakdownItem[], spread: boolean) {
  const rows = items.filter(item => item.count > 0);
  if (rows.length === 0) return null;
  return {
    labels: rows.map(item => chartLabel(item.specialty, spread)),
    datasets: [{ data: rows.map(item => item.count) }],
    count: rows.length,
  };
}

/** The comparison chart's two lines over every specialty. */
export function comparisonLineData(rows: readonly SpecialtyComparisonRow[], spread: boolean) {
  if (rows.length === 0) return null;
  return {
    labels: rows.map(r => chartLabel(r.specialty, spread)),
    clinicians: rows.map(r => r.clinicians),
    patients: rows.map(r => r.patients),
    count: rows.length,
  };
}

/** "Showing all 14 specialties" under a chart, so nobody looks for a cut-off. */
export function showingAllText(count: number): string {
  return `Showing all ${count} ${count === 1 ? 'specialty' : 'specialties'}`;
}
