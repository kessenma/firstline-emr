// apps/mobile/src/utils/__tests__/numberFormat.test.ts
//
// Clinical numbers on the phone follow the person's number format (README D21); the edit
// form is filled with the plain number, so saving an untouched form is never refused.
import { createI18n, setActiveI18n } from '@firstline/shared/i18n';
import type { ObservationRow } from '@firstline/shared/visits';
import { draftFromVital, formatNumber } from '../../components/patient-chart/visits/visitsLogic';

afterEach(() => {
  setActiveI18n(null);
});

const bp = {
  id: 'o2', patientId: 'p1', encounterId: 'e1', category: 'vital_signs', codeSystem: 'http://loinc.org', code: '85354-9',
  codeDisplay: 'Blood pressure', text: 'Blood pressure', valueNum: null, unit: null, valueText: null,
  components: [
    { code: '8480-6', display: 'Systolic', value: 120.5, unit: 'mm[Hg]' },
    { code: '8462-4', display: 'Diastolic', value: 80, unit: 'mm[Hg]' },
  ],
  referenceRangeText: null, effectiveAt: '2026-03-04T14:05:00.000Z', status: 'final',
} as unknown as ObservationRow;

describe('a clinical number on the phone', () => {
  it('decimal point by default, as before', () => {
    expect(formatNumber(36.8)).toBe('36.8');
    expect(formatNumber(1.234)).toBe('1.23');
  });

  it('decimal comma and Arabic-Indic digits when the person chose them', () => {
    setActiveI18n(createI18n('en', null, { number: 'comma' }));
    expect(formatNumber(36.8)).toBe('36,8');
    setActiveI18n(createI18n('ar', null, { number: 'arabic' }));
    expect(formatNumber(36.8)).toBe('٣٦٫٨');
  });

  it('the edit form starts from the plain number, whatever the format', () => {
    setActiveI18n(createI18n('de', null, { number: 'comma' }));
    expect(draftFromVital(bp)?.draft.systolic).toBe('120.5');
  });
});
