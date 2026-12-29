// packages/shared/src/anesthesia/infusions.test.ts
// Drips: what each kind of entry may carry, and how a case's entries read as drips. Nothing
// here works out a rate or a total.
import { describe, expect, test } from 'bun:test';
import {
  INFUSION_STEP_KINDS,
  INFUSION_TOTAL_SOURCES,
  infusionsOf,
  runningInfusions,
  validateInfusionStepFields,
  type CaseInfusionStep,
} from './infusions';
import * as infusions from './infusions';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const CASE = '99999999-9999-4999-8999-999999999999';

function step(id: string, infusionId: string, kind: CaseInfusionStep['step'], minute: number, over: Partial<CaseInfusionStep> = {}): CaseInfusionStep {
  const t = new Date(Date.UTC(2026, 0, 5, 9, minute)).toISOString();
  return {
    id,
    caseId: CASE,
    happenedAt: t,
    enteredAt: t,
    authorId: null,
    authorName: 'Made-up Person',
    deviceId: 'device-1',
    status: 'final',
    struckAt: null,
    struckByName: null,
    infusionId,
    step: kind,
    drug: 'Madeupofol',
    drugKey: null,
    strength: '10 mg/ml',
    route: 'IV',
    rate: kind === 'stop' ? null : 20,
    rateUnit: kind === 'stop' ? null : 'ml/h',
    total: null,
    totalUnit: null,
    totalSource: null,
    ...over,
  };
}

describe('the fields of a drip entry', () => {
  test('a start carries a rate and a unit as typed, and names itself', () => {
    const r = validateInfusionStepFields({ id: A, infusionId: A, step: 'start', drug: ' Madeupofol ', rate: '20', rateUnit: 'ml/h' });
    expect(r).toEqual({
      ok: true,
      value: {
        infusionId: A,
        step: 'start',
        drug: 'Madeupofol',
        drugKey: null,
        strength: null,
        route: null,
        rate: 20,
        rateUnit: 'ml/h',
        total: null,
        totalUnit: null,
        totalSource: null,
      },
    });
    const other = validateInfusionStepFields({ id: A, infusionId: B, step: 'start', drug: 'X', rate: 1, rateUnit: 'ml/h' });
    expect(other).toEqual({ ok: false, errors: ['A start carries its own id as infusionId.'] });
  });

  test('a phone row with column names reads the same', () => {
    const r = validateInfusionStepFields({ id: B, infusion_id: A, step: 'rate', drug: 'Madeupofol', drug_key: 'madeupofol', rate: 15, rate_unit: 'mcg/kg/min' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.infusionId).toBe(A);
      expect(r.value.drugKey).toBe('madeupofol');
      expect(r.value.rateUnit).toBe('mcg/kg/min');
    }
  });

  test('a start or a rate change without a rate above 0, or with a total, is refused', () => {
    for (const rate of [0, -1, 'fast', null, undefined]) {
      expect(validateInfusionStepFields({ id: A, infusionId: A, step: 'start', drug: 'X', rate, rateUnit: 'ml/h' }).ok).toBe(false);
    }
    expect(validateInfusionStepFields({ id: B, infusionId: A, step: 'rate', drug: 'X', rate: 5 }).ok).toBe(false);
    const withTotal = validateInfusionStepFields({ id: B, infusionId: A, step: 'rate', drug: 'X', rate: 5, rateUnit: 'ml/h', total: 3, totalUnit: 'ml', totalSource: 'typed' });
    expect(withTotal).toEqual({ ok: false, errors: ['Only a stop has a total.'] });
  });

  test('a stop has no rate; its total is optional and says whether it was typed or taken', () => {
    expect(validateInfusionStepFields({ id: C, infusionId: A, step: 'stop', drug: 'X' }).ok).toBe(true);
    const typed = validateInfusionStepFields({ id: C, infusionId: A, step: 'stop', drug: 'X', total: '31.5', totalUnit: 'ml', totalSource: 'taken' });
    expect(typed.ok).toBe(true);
    if (typed.ok) expect(typed.value).toMatchObject({ rate: null, rateUnit: null, total: 31.5, totalUnit: 'ml', totalSource: 'taken' });
    expect(validateInfusionStepFields({ id: C, infusionId: A, step: 'stop', drug: 'X', total: 0, totalUnit: 'ml', totalSource: 'typed' }).ok).toBe(true);
    expect(validateInfusionStepFields({ id: C, infusionId: A, step: 'stop', drug: 'X', total: 3 }).ok).toBe(false);
    expect(validateInfusionStepFields({ id: C, infusionId: A, step: 'stop', drug: 'X', total: 3, totalUnit: 'ml', totalSource: 'guessed' }).ok).toBe(false);
    expect(validateInfusionStepFields({ id: C, infusionId: A, step: 'stop', drug: 'X', total: -1, totalUnit: 'ml', totalSource: 'typed' }).ok).toBe(false);
    expect(validateInfusionStepFields({ id: C, infusionId: A, step: 'stop', drug: 'X', totalUnit: 'ml' }).ok).toBe(false);
    expect(validateInfusionStepFields({ id: C, infusionId: A, step: 'stop', drug: 'X', rate: 5, rateUnit: 'ml/h' })).toEqual({
      ok: false,
      errors: ['A stop has no rate.'],
    });
  });

  test('a drug, a known step and a drip id are needed; long text is refused, not cut', () => {
    expect(validateInfusionStepFields({ id: A, infusionId: A, step: 'start', rate: 1, rateUnit: 'ml/h' }).ok).toBe(false);
    expect(validateInfusionStepFields({ id: A, infusionId: A, step: 'pause', drug: 'X', rate: 1, rateUnit: 'ml/h' }).ok).toBe(false);
    expect(validateInfusionStepFields({ id: A, step: 'start', drug: 'X', rate: 1, rateUnit: 'ml/h' }).ok).toBe(false);
    expect(validateInfusionStepFields({ id: A, infusionId: A, step: 'start', drug: 'X', rate: 1, rateUnit: 'u'.repeat(33) }).ok).toBe(false);
    expect(validateInfusionStepFields('start').ok).toBe(false);
  });

  test('the value lists', () => {
    expect([...INFUSION_STEP_KINDS]).toEqual(['start', 'rate', 'stop']);
    expect([...INFUSION_TOTAL_SOURCES]).toEqual(['typed', 'taken']);
  });
});

describe('the drips of a case', () => {
  test('entries are grouped by drip, oldest first; a drip without a stop is running', () => {
    const steps = [
      step(B, A, 'rate', 30, { rate: 15 }),
      step(A, A, 'start', 0),
      step(C, C, 'start', 10, { drug: 'Otherdrug' }),
    ];
    const drips = infusionsOf(steps);
    expect(drips.map((d) => d.infusionId)).toEqual([A, C]);
    expect(drips[0].start?.id).toBe(A);
    expect(drips[0].rates.map((r) => r.rate)).toEqual([15]);
    expect(drips[0].running).toBe(true);
    expect(runningInfusions(steps).map((d) => d.drug)).toEqual(['Madeupofol', 'Otherdrug']);
  });

  test('a stop ends it; a struck stop does not; two stops are both kept', () => {
    const start = step(A, A, 'start', 0);
    const stop1 = step(B, A, 'stop', 40, { total: 30, totalUnit: 'ml', totalSource: 'typed' });
    const stop2 = step(C, A, 'stop', 41);
    expect(infusionsOf([start, stop1])[0].running).toBe(false);
    expect(infusionsOf([start, { ...stop1, status: 'entered_in_error' }])[0].running).toBe(true);
    const twice = infusionsOf([start, stop1, stop2])[0];
    expect(twice.stops.length).toBe(2);
    expect(twice.stoppedTwice).toBe(true);
  });

  test('a stop that arrived before its start is kept and shown without one', () => {
    const drip = infusionsOf([step(B, A, 'stop', 40)])[0];
    expect(drip.start).toBeNull();
    expect(drip.drug).toBe('Madeupofol');
    expect(drip.running).toBe(false);
  });
});

describe('what this file does not do', () => {
  test('it exports nothing that proposes or works out a rate or a total', () => {
    const names = Object.keys(infusions).join(' ').toLowerCase();
    for (const word of ['propose', 'suggest', 'compute', 'calculate', 'convert', 'workedout', 'figure']) {
      expect(names.includes(word)).toBe(false);
    }
  });
});
