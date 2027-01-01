// packages/shared/src/anesthesia/rounds.ts
// The 5-minute round: which fields it asks for, the number pad's typing rules, what gets saved.
//
// Rules from the plan (D6, F12):
// - The last reading shows as a grey hint beside the field, never as a filled value, and there
//   is no "same as last": every number is typed.
// - A value outside the usual range gets the same gentle note as the vitals form ("is outside
//   the usual range") and still saves. That note at entry time is the only reaction to a value
//   anywhere in the prototype: no alarm, no colour on the record.
import { VITAL_SIGNS, isOutsideRange, isUnclearNumber, readTypedNumber, typedNumberHelp, type VitalSignKey } from '../visits';
import type { I18n } from '../i18n';
import { RECORD_ENGLISH, i18nFor } from './reader';
import { formatAmount } from './totals';
import type { CaseReading, Monitors, RoundNumberKey, StaffingMode } from './types';

export interface RoundField {
  key: RoundNumberKey;
  label: string;
  unit: string;
  /** Whether the pad offers a decimal point. */
  decimals: boolean;
}

const PULSE: RoundField = { key: 'pulse', label: 'Pulse', unit: '/min', decimals: false };
const SYSTOLIC: RoundField = { key: 'systolic', label: 'Systolic', unit: 'mmHg', decimals: false };
const DIASTOLIC: RoundField = { key: 'diastolic', label: 'Diastolic', unit: 'mmHg', decimals: false };
const SPO2: RoundField = { key: 'spo2', label: 'SpO2', unit: '%', decimals: false };
const ETCO2: RoundField = { key: 'etco2', label: 'EtCO2', unit: 'mmHg', decimals: false };
const RESPIRATION: RoundField = { key: 'respiration', label: 'Respiration', unit: '/min', decimals: false };
const TEMPERATURE: RoundField = { key: 'temperature', label: 'Temperature', unit: '°C', decimals: true };

export const ALL_ROUND_FIELDS: readonly RoundField[] = [
  PULSE, SYSTOLIC, DIASTOLIC, SPO2, ETCO2, RESPIRATION, TEMPERATURE,
];

/**
 * The fields of this case's round, in order: pulse, pressure, SpO2, then what the case's
 * monitors add. A monitor that isn't in use takes its field away (plan D7): no cuff, no pressure
 * fields. Pulse is always asked; it can be counted by hand.
 */
export function roundFields(monitors: Monitors): RoundField[] {
  const out: RoundField[] = [PULSE];
  if (monitors.bp_cuff.inUse) out.push(SYSTOLIC, DIASTOLIC);
  if (monitors.pulse_oximeter.inUse) out.push(SPO2);
  if (monitors.capnography.inUse) out.push(ETCO2, RESPIRATION);
  if (monitors.temperature.inUse) out.push(TEMPERATURE);
  return out;
}

/** Mode 2 asks the watcher "Responds to voice?" on every round (plan D4). */
export function asksRespondsToVoice(mode: StaffingMode): boolean {
  return mode === 'surgeon_led';
}

export type RoundDraft = Record<RoundNumberKey, string> & { respondsToVoice: 'yes' | 'no' | null };

/** Every field empty. Nothing is carried over from the last round. */
export function emptyRoundDraft(): RoundDraft {
  return {
    pulse: '', systolic: '', diastolic: '', spo2: '', etco2: '', respiration: '', temperature: '',
    respondsToVoice: null,
  };
}

export type PadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'back';

/** One press on the number pad: digits, one decimal point where allowed, backspace. */
export function pressPad(value: string, key: PadKey, decimals: boolean, maxLength = 6): string {
  if (key === 'back') return value.slice(0, -1);
  if (key === '.') {
    if (!decimals || value.includes('.')) return value;
    return value === '' ? '0.' : `${value}.`;
  }
  if (value.length >= maxLength) return value;
  if (value === '0') return key;
  return `${value}${key}`;
}

/**
 * A typed number, or null when the field is empty or the number can't be read for sure
 * (`1.000`: 1 or 1000? See `readTypedNumber`). "36." reads as 36.
 */
export function padNumber(value: string): number | null {
  const read = readTypedNumber(value);
  return read.ok ? read.value : null;
}

/** The sentence for a pad value that can't be read for sure, or null. */
export function unclearPadValue(label: string, value: string, i18n?: I18n): string | null {
  return isUnclearNumber(readTypedNumber(value)) ? typedNumberHelp(label, i18n) : null;
}

/** The last reading as grey hints: text shown next to a field, never put into it. */
export function roundHints(last: CaseReading | null): Partial<Record<RoundNumberKey, string>> {
  const out: Partial<Record<RoundNumberKey, string>> = {};
  if (!last) return out;
  for (const f of ALL_ROUND_FIELDS) {
    const v = last[f.key];
    if (v !== null && v !== undefined) out[f.key] = `last ${formatAmount(v)}`;
  }
  return out;
}

const RANGE_KEY: Partial<Record<RoundNumberKey, { vital: VitalSignKey; ucum: string }>> = {
  pulse: { vital: 'heart_rate', ucum: '/min' },
  spo2: { vital: 'oxygen_saturation', ucum: '%' },
  respiration: { vital: 'respiratory_rate', ucum: '/min' },
  temperature: { vital: 'temperature', ucum: 'Cel' },
};

/**
 * "Check this value" notes for what was typed, worded like the vitals form. Pulse, SpO2,
 * respiration and temperature use `isOutsideRange`; the two pressure parts use the ranges the
 * vitals form uses for them. EtCO2 has no range in the app, so it gets no note.
 */
export function roundWarnings(draft: RoundDraft, fields: readonly RoundField[], i18n: I18n = RECORD_ENGLISH): string[] {
  const { t } = i18nFor(i18n);
  const out: string[] = [];
  const bp = VITAL_SIGNS.blood_pressure.components ?? [];
  for (const f of fields) {
    const v = padNumber(draft[f.key]);
    if (v === null) continue;
    const range = RANGE_KEY[f.key];
    if (range) {
      if (isOutsideRange(range.vital, v, range.ucum)) {
        const u = VITAL_SIGNS[range.vital].units.find((x) => x.ucum === range.ucum);
        out.push(t('Check this value: {label} {value} is outside the usual range ({range}).', { label: f.label, value: `${formatAmount(v)} ${f.unit}`, range: `${u?.min}–${u?.max}` }));
      }
      continue;
    }
    const part = bp.find((p) => p.key === f.key);
    if (part && (v < part.unit.min || v > part.unit.max)) {
      out.push(t('Check this value: {label} {value} is outside the usual range ({range}).', { label: f.label, value: `${formatAmount(v)} mmHg`, range: `${part.unit.min}–${part.unit.max}` }));
    }
  }
  const sys = fields.some((f) => f.key === 'systolic') ? padNumber(draft.systolic) : null;
  const dia = fields.some((f) => f.key === 'diastolic') ? padNumber(draft.diastolic) : null;
  if (sys !== null && dia !== null && sys <= dia) {
    out.push(t('Check this value: systolic is usually higher than diastolic.'));
  }
  return out;
}

export type RoundValues = Record<RoundNumberKey, number | null> & { respondsToVoice: 'yes' | 'no' | null };

/**
 * What the round saves: only the fields this case asks for, each a number or empty. A round
 * with nothing in it isn't saved. Out-of-range values save like any other.
 */
export function readRound(
  draft: RoundDraft,
  fields: readonly RoundField[],
  askVoice: boolean,
  i18n: I18n = RECORD_ENGLISH,
): { ok: true; values: RoundValues } | { ok: false; error: string } {
  const { t } = i18nFor(i18n);
  const values: RoundValues = {
    pulse: null, systolic: null, diastolic: null, spo2: null, etco2: null, respiration: null,
    temperature: null, respondsToVoice: askVoice ? draft.respondsToVoice : null,
  };
  let any = values.respondsToVoice !== null;
  for (const f of fields) {
    const raw = draft[f.key].trim();
    if (raw === '') continue;
    const v = padNumber(raw);
    if (v === null) return { ok: false, error: unclearPadValue(f.label, raw, i18n) ?? t('{label}: enter a number.', { label: f.label }) };
    values[f.key] = v;
    any = true;
  }
  if (!any) return { ok: false, error: t('Enter at least one reading.') };
  return { ok: true, values };
}

/** "118/72 · 76 · SpO2 98": the last readings line on the now view. */
export function lastReadingLine(r: CaseReading | null, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  if (!r) return t('No round yet');
  const parts: string[] = [];
  if (r.systolic !== null || r.diastolic !== null) {
    parts.push(`${r.systolic !== null ? formatAmount(r.systolic) : '?'}/${r.diastolic !== null ? formatAmount(r.diastolic) : '?'}`);
  }
  if (r.pulse !== null) parts.push(t('pulse {value}', { value: formatAmount(r.pulse) }));
  if (r.spo2 !== null) parts.push(t('SpO2 {value}', { value: formatAmount(r.spo2) }));
  if (r.etco2 !== null) parts.push(t('EtCO2 {value}', { value: formatAmount(r.etco2) }));
  if (r.respiration !== null) parts.push(t('resp {value}', { value: formatAmount(r.respiration) }));
  if (r.temperature !== null) parts.push(t('temp {value}', { value: formatAmount(r.temperature) }));
  if (r.respondsToVoice === 'yes') parts.push(t('responds to voice: yes'));
  else if (r.respondsToVoice === 'no') parts.push(t('responds to voice: no'));
  else if (r.respondsToVoice) parts.push(t('responds to voice: {answer}', { answer: r.respondsToVoice }));
  return parts.length ? parts.join(' · ') : t('No values');
}
