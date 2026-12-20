// The prototype's phone-only pieces: facts read from the chart and the on/off switch. The
// shared logic is tested in packages/shared/src/anesthesia.
import { MINUTE_MS } from '@firstline/shared/anesthesia';
import { at, iso } from '@firstline/shared/anesthesia/testing';
import type { ListItemRow } from '@firstline/shared/clinical';
import {
  WEIGHT_CODE,
  allergyLine,
  chartWeight,
  patientInitials,
  weightKgText,
  weightLine,
} from '../anesthesia/chartFacts';
import { ANESTHESIA_PROTOTYPE_KEY, createPrototypeSwitch } from '../anesthesia/prototypeSwitch';

describe('anesthesia chart facts', () => {
  test('initials only', () => {
    expect(patientInitials('Mahmoud', 'Qasem')).toBe('M.Q.');
    expect(patientInitials(null, undefined)).toBe('N/A');
  });

  test('the latest dated weight reading wins; the typed weight has no date', () => {
    const readings = [
      { value_num: 60, unit: 'kg', effective_at: iso('09:00') },
      { value_num: '62.0', unit: 'kg', effective_at: '2026-03-03 23:59:00.000Z' },
      { value_num: 'x', unit: 'kg', effective_at: iso('10:00') },
      { value_num: 70, unit: 'stone', effective_at: iso('10:00') },
      { value_num: 70, unit: 'kg', effective_at: null },
    ];
    const w = chartWeight({ weight_value: 55, weight_unit: 'kg' }, readings);
    expect(w?.kg).toBe(62);
    expect(w?.measuredAt).toBe('2026-03-03 23:59:00.000Z');
    expect(chartWeight({ weight_value: '55', weight_unit: 'kg' }, [])).toEqual({ kg: 55, measuredAt: null });
    expect(chartWeight({ weight_value: 100, weight_unit: '[lb_av]' }, undefined)?.kg).toBeCloseTo(45.36, 2);
    expect(chartWeight({ weight_value: null, weight_unit: null }, [])).toBeNull();
    expect(chartWeight({ weight_value: 55, weight_unit: 7 }, [])).toBeNull();
    expect(chartWeight(null, undefined)).toBeNull();
    expect(WEIGHT_CODE).toBe('29463-7');
  });

  test('the weight line says when it was measured', () => {
    const now = at('14:00');
    expect(weightLine(null, now)).toBe('no weight');
    expect(weightLine({ kg: 62, measuredAt: null }, now)).toBe('62 kg (date not recorded)');
    expect(weightLine({ kg: 62.04, measuredAt: new Date(now - 2 * 24 * 60 * MINUTE_MS).toISOString() }, now)).toBe(
      '62 kg (weighed 2 days ago)',
    );
    expect(weightKgText(45.3592)).toBe('45.4 kg');
  });

  test('allergies from the chart’s list', () => {
    const item = (over: Partial<ListItemRow>): ListItemRow =>
      ({ id: 'a', patientId: 'p', kind: 'allergy', text: 'Penicillin', status: 'active', code: null, codeSystem: null, ...over }) as ListItemRow;
    expect(allergyLine([])).toBe('Allergies: not recorded');
    expect(allergyLine([item({})])).toBe('Allergy: Penicillin');
    expect(allergyLine([item({}), item({ id: 'b', text: 'Latex' })])).toBe('Allergies: Penicillin, Latex');
    expect(allergyLine([item({ status: 'inactive' })])).toBe('Allergies: not recorded');
    expect(allergyLine([item({ kind: 'problem' })])).toBe('Allergies: not recorded');
  });
});

describe('anesthesia prototype switch', () => {
  const memory = () => {
    const values = new Map<string, boolean>();
    return {
      values,
      getBoolean: (key: string) => values.get(key),
      set: (key: string, value: boolean) => void values.set(key, value),
    };
  };

  test('off until someone turns it on, and it stays as set', () => {
    const storage = memory();
    const sw = createPrototypeSwitch(storage);
    expect(sw.get()).toBe(false);
    sw.set(true);
    expect(sw.get()).toBe(true);
    expect(storage.values.get(ANESTHESIA_PROTOTYPE_KEY)).toBe(true);
    expect(createPrototypeSwitch(storage).get()).toBe(true);
    sw.set(false);
    expect(sw.get()).toBe(false);
  });

  test('listeners hear changes only, until they unsubscribe', () => {
    const sw = createPrototypeSwitch(memory());
    const heard = jest.fn();
    const stop = sw.subscribe(heard);
    sw.set(false);
    expect(heard).not.toHaveBeenCalled();
    sw.set(true);
    sw.set(true);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    sw.set(false);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  test('storage that throws reads as off', () => {
    const sw = createPrototypeSwitch({
      getBoolean: () => {
        throw new Error('no storage');
      },
      set: () => {},
    });
    expect(sw.get()).toBe(false);
  });
});
