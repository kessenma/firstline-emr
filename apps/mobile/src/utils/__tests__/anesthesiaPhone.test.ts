// The record's phone-only pieces: facts read from the chart, the gate and ids. The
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
import { BETA_BADGE, BETA_LINE, FEATURE_OFF_SCREEN, FEATURE_TITLE, isAnesthesiaOn } from '../anesthesia/feature';
import { newRecordId } from '../anesthesia/ids';
import { isUuid } from '@firstline/shared/anesthesia';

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

describe('the one gate: the organization’s beta feature', () => {
  test('on only when the profile lists the anesthesia record', () => {
    expect(isAnesthesiaOn({ betaFeatures: ['anesthesia_record'] })).toBe(true);
    expect(isAnesthesiaOn({ betaFeatures: ['other', 'anesthesia_record'] })).toBe(true);
  });

  test('off for no profile, an older server without the list, an empty list, or another feature', () => {
    expect(isAnesthesiaOn(null)).toBe(false);
    expect(isAnesthesiaOn(undefined)).toBe(false);
    expect(isAnesthesiaOn({})).toBe(false);
    expect(isAnesthesiaOn({ betaFeatures: null })).toBe(false);
    expect(isAnesthesiaOn({ betaFeatures: [] })).toBe(false);
    expect(isAnesthesiaOn({ betaFeatures: ['anesthesia'] })).toBe(false);
  });

  test('the words on screen', () => {
    expect(BETA_LINE).toBe('Built from research. Not yet reviewed by an anesthesiologist.');
    expect(BETA_BADGE).toBe('In review');
    expect(FEATURE_TITLE).toBe('Anesthesia record');
    expect(FEATURE_OFF_SCREEN).toContain('Nothing recorded is removed.');
  });
});

describe('ids for new rows', () => {
  test('a random uuid v4 the server accepts, from the given random source', () => {
    let next = 0;
    const source = {
      getRandomValues: (bytes: Uint8Array) => {
        for (let i = 0; i < bytes.length; i += 1) {
          next = (next + 37) % 251;
          bytes[i] = next;
        }
        return bytes;
      },
    };
    const id = newRecordId(source);
    expect(isUuid(id)).toBe(true);
    expect(id[14]).toBe('4');
    expect('89ab').toContain(id[19]);
    expect(newRecordId(source)).not.toBe(id);
  });

  test('without a random source it still gives a well-formed id', () => {
    expect(isUuid(newRecordId({}))).toBe(true);
    expect(isUuid(newRecordId())).toBe(true);
  });
});
