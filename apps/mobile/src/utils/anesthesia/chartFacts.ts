// apps/mobile/src/utils/anesthesia/chartFacts.ts
// What the case header reads from the patient's chart: initials, weight with the date it was
// measured, and allergies. Read from the chart each time, never copied into the case (plan,
// Data model: "Allergies and weight are read from the chart, not copied").
import { allergyState, type ListItemRow } from '@firstline/shared/clinical';
import { getAnonymizedName } from '@firstline/shared/patient-utils';
import { VITAL_SIGNS, weightInKg } from '@firstline/shared/visits';
import { toMs } from '@firstline/shared/anesthesia';
import { plural, t } from '@firstline/shared/i18n';
import { formatAmount } from '@firstline/shared/anesthesia';

/** The code weight readings are stored under (patient_observations.code). */
export const WEIGHT_CODE = VITAL_SIGNS.weight.code;

export const WEIGHT_READINGS_SQL = `SELECT value_num, unit, effective_at FROM patient_observations
  WHERE patient_id = ? AND code = '${WEIGHT_CODE}' AND (status IS NULL OR status != 'entered_in_error')
  ORDER BY effective_at DESC LIMIT 20`;

export const PATIENT_FACTS_SQL =
  'SELECT id, first_name, last_name, weight_value, weight_unit FROM patients WHERE id = ? LIMIT 1';

/** Initials only, as the patient list shows them. */
export function patientInitials(firstName: unknown, lastName: unknown): string {
  const s = (v: unknown) => (typeof v === 'string' ? v : null);
  return getAnonymizedName(s(firstName), s(lastName));
}

export interface ChartWeight {
  kg: number;
  /** When it was measured (ISO), or null for the typed weight on Patient Info, which has no date. */
  measuredAt: string | null;
}

function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * The weight to show: the latest weight reading from a visit (it has a date), else the weight
 * typed on Patient Info (no date is kept for that one). Pounds are shown in kilograms.
 */
export function chartWeight(
  patient: { weight_value?: unknown; weight_unit?: unknown } | null | undefined,
  readings: readonly { value_num?: unknown; unit?: unknown; effective_at?: unknown }[] | undefined,
): ChartWeight | null {
  let best: { kg: number; at: string; ms: number } | null = null;
  for (const r of readings ?? []) {
    const value = toNumber(r.value_num);
    const kg = value === null ? null : weightInKg(value, typeof r.unit === 'string' ? r.unit : null);
    const at = typeof r.effective_at === 'string' ? r.effective_at : null;
    const ms = toMs(at);
    if (kg === null || at === null || ms === null) continue;
    if (!best || ms > best.ms) best = { kg, at, ms };
  }
  if (best) return { kg: best.kg, measuredAt: best.at };

  const typed = toNumber(patient?.weight_value);
  const kg = typed === null ? null : weightInKg(typed, typeof patient?.weight_unit === 'string' ? patient.weight_unit : null);
  return kg === null ? null : { kg, measuredAt: null };
}

export function weightKgText(kg: number): string {
  return `${formatAmount(Math.round(kg * 10) / 10)} kg`;
}

/** "62 kg (weighed 2 days ago)", "62 kg (date not recorded)" or "no weight". */
export function weightLine(weight: ChartWeight | null, nowMs: number): string {
  if (!weight) return t('no weight');
  const ms = toMs(weight.measuredAt);
  // The weight goes in as a value: number and unit, never translated.
  const kg = weightKgText(weight.kg);
  if (ms === null) return t('{weight} (date not recorded)', { weight: kg });
  const days = calendarDaysAgo(ms, nowMs);
  if (days <= 0) return t('{weight} (weighed today)', { weight: kg });
  if (days === 1) return t('{weight} (weighed yesterday)', { weight: kg });
  return plural(days, { one: '{weight} (weighed # day ago)', other: '{weight} (weighed # days ago)' }, { weight: kg });
}

/** Whole days between two instants on this phone's calendar (`daysAgoLabel` counts the same way). */
function calendarDaysAgo(thenMs: number, nowMs: number): number {
  const startOfDay = (ms: number) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  return Math.round((startOfDay(nowMs) - startOfDay(thenMs)) / (24 * 60 * 60_000));
}

/** "Allergy: penicillin, latex", "No known allergies" or "Allergies: not recorded". */
export function allergyLine(items: readonly ListItemRow[]): string {
  const state = allergyState(items);
  if (state.realActive.length > 0) {
    const names = state.realActive.map((a) => a.text.trim()).filter(Boolean);
    // The names are what was typed on the chart: never translated.
    return names.length === 1 ? t('Allergy: {names}', { names: names.join(', ') }) : t('Allergies: {names}', { names: names.join(', ') });
  }
  if (state.activeNka) return t('No known allergies');
  return t('Allergies: not recorded');
}
