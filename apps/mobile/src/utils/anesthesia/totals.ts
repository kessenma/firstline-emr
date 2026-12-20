// apps/mobile/src/utils/anesthesia/totals.ts
// Sums for the record: a running total per drug and per fluid, and the typed dose divided by
// the patient's weight. These are sums of what was typed, never advice (plan D9, F22):
// - no limit, no comparison, no judgement of any number;
// - units are kept exactly as typed. Milligrams and micrograms are never converted into each
//   other, so a drug charted in two units shows two totals.
import { byHappened, active } from './entries';
import type { CaseDose, CaseFluid, FluidKind } from './types';

/** A number as typed, without float noise: 0.1 + 0.2 shows as 0.3. Up to 3 decimals. */
export function formatAmount(n: number): string {
  if (!Number.isFinite(n)) return '';
  const rounded = Math.round(n * 1000) / 1000;
  return String(rounded);
}

/** Drug names match without regard to case or stray spaces: "ketamine " and "Ketamine". */
export function drugId(dose: Pick<CaseDose, 'drug' | 'drugKey'>): string {
  return dose.drugKey ?? dose.drug.trim().toLowerCase().replace(/\s+/g, ' ');
}

export interface DrugTotal {
  id: string;
  /** Name as first charted. */
  drug: string;
  /** One sum per unit typed, in the order the units first appeared. */
  amounts: { unit: string; total: number; count: number }[];
}

/** Running totals per drug, in the order each drug was first given. Struck doses don't count. */
export function doseTotals(doses: readonly CaseDose[]): DrugTotal[] {
  const out: DrugTotal[] = [];
  for (const d of byHappened(active(doses))) {
    const id = drugId(d);
    let row = out.find((r) => r.id === id);
    if (!row) {
      row = { id, drug: d.drug.trim(), amounts: [] };
      out.push(row);
    }
    const unit = d.unit.trim();
    let amount = row.amounts.find((a) => a.unit === unit);
    if (!amount) {
      amount = { unit, total: 0, count: 0 };
      row.amounts.push(amount);
    }
    amount.total += d.dose;
    amount.count += 1;
  }
  return out;
}

/** "150 mg", or "150 mg + 100 mcg" when two units were typed. */
export function totalText(total: Pick<DrugTotal, 'amounts'>): string {
  return total.amounts.map((a) => `${formatAmount(a.total)} ${a.unit}`).join(' + ');
}

/** The total so far for one drug (by list key or typed name), or '' when none was given. */
export function totalForDrug(doses: readonly CaseDose[], drug: Pick<CaseDose, 'drug' | 'drugKey'>): string {
  const row = doseTotals(doses).find((r) => r.id === drugId(drug));
  return row ? totalText(row) : '';
}

/** Units a dose per kilogram is shown for. The unit stays as typed: mg gives mg per kg. */
const PER_KG_UNITS: readonly string[] = ['mg', 'mcg', 'g'];

/**
 * The typed dose divided by the weight: "1.61 mg per kg". Null without a weight, a dose, or a
 * unit of mass. A plain division of two typed numbers; it says nothing about what to give.
 */
export function perKgText(dose: number | null, unit: string, weightKg: number | null): string | null {
  if (dose === null || !Number.isFinite(dose) || dose <= 0) return null;
  if (weightKg === null || !Number.isFinite(weightKg) || weightKg <= 0) return null;
  const u = unit.trim();
  if (!PER_KG_UNITS.includes(u)) return null;
  const perKg = dose / weightKg;
  const shown = perKg >= 10 ? Math.round(perKg * 10) / 10 : Math.round(perKg * 100) / 100;
  return `${shown} ${u} per kg`;
}

export type FluidTotals = Record<FluidKind, number>;

/** Millilitres per kind. Struck entries don't count. */
export function fluidTotals(fluids: readonly CaseFluid[]): FluidTotals {
  const out: FluidTotals = { fluid_in: 0, blood_product: 0, blood_loss: 0, urine: 0 };
  for (const f of active(fluids)) out[f.kind] += f.volumeMl;
  return out;
}
