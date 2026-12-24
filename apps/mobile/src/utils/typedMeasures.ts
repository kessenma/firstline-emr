// apps/mobile/src/utils/typedMeasures.ts
// The patient's typed height and weight on Patient Info (Q74): new columns on the patient row
// (height_value/height_unit, weight_value/weight_unit), stored as entered and shown in each
// viewer's units. Pure; tested in __tests__/typedMeasures.test.ts. The server checks the same
// shapes with readTypedMeasures (@firstline/shared/visits) on PATCH /api/patient/{id}.
import {
  FEET_INCHES,
  TYPED_MEASURE_UNITS,
  UCUM_UNITS,
  emptyMeasureEntry,
  measureEntryOf,
  readMeasureEntry,
  type MeasureEntry,
  type TypedMeasures,
  type UnitSystem,
} from '@firstline/shared/visits';
import { strictMeasureEntry } from '../i18n/typedNumbers';

export type TypedKind = 'height' | 'weight';

/** Toggle choices on Patient Info: feet + inches as well (stored as total inches). */
export const TYPED_ENTRY_UNITS: Record<TypedKind, readonly string[]> = {
  height: [UCUM_UNITS.cm, FEET_INCHES, UCUM_UNITS.inch],
  weight: [UCUM_UNITS.kg, UCUM_UNITS.lb],
};

/** A numeric column as a number: PowerSync may give REAL or numeric text ("176.00"). */
function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v.trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

function unitOf(kind: TypedKind, v: unknown): string | null {
  const allowed: readonly string[] = TYPED_MEASURE_UNITS[kind];
  return typeof v === 'string' && allowed.includes(v) ? v : null;
}

/** The four columns of a synced patient row; a value without a known unit counts as empty. */
export function typedMeasuresFromRow(row: Record<string, unknown>): TypedMeasures {
  const hv = num(row.height_value);
  const hu = unitOf('height', row.height_unit);
  const wv = num(row.weight_value);
  const wu = unitOf('weight', row.weight_unit);
  return {
    heightValue: hv !== null && hu ? hv : null,
    heightUnit: hv !== null && hu ? hu : null,
    weightValue: wv !== null && wu ? wv : null,
    weightUnit: wv !== null && wu ? wu : null,
  };
}

/** The edit field for a stored value: in the unit it was entered in, else the viewer's units. */
export function typedMeasureEntry(
  kind: TypedKind,
  value: number | null | undefined,
  unit: string | null | undefined,
  system: UnitSystem,
): MeasureEntry {
  if (value != null && unit) return measureEntryOf(value, unit);
  return emptyMeasureEntry(kind, system);
}

export type TypedMeasuresPatch =
  | { ok: true; patch: Partial<TypedMeasures> }
  | { ok: false; error: string };

const LABELS: Record<TypedKind, string> = { height: 'Height', weight: 'Weight' };

/**
 * What to send for the edited fields: only a pair that changed (value and unit together, as the
 * route takes them); an emptied field sends null to clear it. Feet + inches become total inches.
 */
export function typedMeasuresPatch(
  stored: TypedMeasures,
  entries: Record<TypedKind, MeasureEntry>,
): TypedMeasuresPatch {
  const patch: Partial<TypedMeasures> = {};
  for (const kind of ['height', 'weight'] as const) {
    // Read strictly first (`2,500` and `2.5.1` are refused, `٢٫٥` is 2.5: i18n/typedNumbers.ts).
    const strict = strictMeasureEntry(entries[kind], LABELS[kind]);
    if (!strict.ok) return { ok: false, error: strict.error };
    const read = readMeasureEntry(strict.entry, LABELS[kind]);
    if (!read.ok) return { ok: false, error: `${read.error}.` };
    const vKey = `${kind}Value` as const;
    const uKey = `${kind}Unit` as const;
    if (read.value === null) {
      if (stored[vKey] !== null) {
        patch[vKey] = null;
        patch[uKey] = null;
      }
      continue;
    }
    const allowed: readonly string[] = TYPED_MEASURE_UNITS[kind];
    if (!allowed.includes(read.unit)) return { ok: false, error: `${LABELS[kind]}: pick a unit.` };
    if (read.value === stored[vKey] && read.unit === stored[uKey]) continue;
    patch[vKey] = read.value;
    patch[uKey] = read.unit;
  }
  return { ok: true, patch };
}
