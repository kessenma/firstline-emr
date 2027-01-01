// The shared i18n facade under the phone's jest, the way phone screens will use it.
// (docs/features/languages/contract.md; the facade's own tests run under bun in
// packages/shared/src/i18n.)
import React from 'react';
import { Text } from 'react-native';
import { render } from '@testing-library/react-native';
import {
  LRI,
  PDI,
  clinicalDate,
  clinicalNumber,
  getLanguage,
  plural,
  pluralCategory,
  setActiveI18n,
  setLanguage,
  stripIsolates,
  t,
} from '@firstline/shared/i18n';
import { readTypedNumber } from '@firstline/shared/visits';
import { __t, __tx } from '@firstline/shared/i18n/auto';
import { Clinical, T } from '@firstline/shared/i18n/react';

const AR = {
  Save: 'حفظ',
  'Hello {name}': 'مرحبًا {name}',
  '{count, plural, one {# patient} other {# patients}}':
    '{count, plural, zero {لا مرضى} one {مريض واحد} two {مريضان} few {# مرضى} many {# مريضًا} other {# مريض}}',
  'No link? Send this code to the bot: <0>{code}</0>': 'لا يوجد رابط؟ أرسل هذا الرمز إلى البوت: <0>{code}</0>',
};

afterEach(() => setActiveI18n(null));

describe('shared i18n facade on the phone', () => {
  it('with no catalog every function gives the English, values filled in', () => {
    expect(getLanguage()).toBe('en');
    expect(t('Hello {name}', { name: 'Amira' })).toBe('Hello Amira');
    expect(__t('Hello {name}', { name: 'Amira' })).toBe('Hello Amira');
    expect(__tx('Age: {age}', { age: undefined })).toBe('Age: ');
    expect(plural(1, { one: '# patient', other: '# patients' })).toBe('1 patient');
    expect(plural(3, { one: '# patient', other: '# patients' })).toBe('3 patients');
  });

  it('<T> and <Clinical> draw their children as written in English', () => {
    const screen = render(
      <Text>
        <T>
          No link? Send this code to the bot: <Text>{'4821'}</Text>
        </T>{' '}
        <Clinical>1.5 mg/kg</Clinical>
      </Text>,
    );
    expect(screen.getByText('No link? Send this code to the bot: 4821 1.5 mg/kg')).toBeTruthy();
  });

  it('Arabic: translations, the six plural forms without Intl.PluralRules, values held in place', () => {
    const real = Intl.PluralRules;
    // The phone's engine has none (plan finding F5): the facade must not need it.
    (Intl as unknown as Record<string, unknown>).PluralRules = undefined;
    try {
      setLanguage('ar', AR);
      expect(t('Save')).toBe('حفظ');
      expect(t('Hello {name}', { name: 'Amira' })).toBe(`مرحبًا ${LRI}Amira${PDI}`);
      expect([0, 1, 2, 3, 11, 100].map((n) => stripIsolates(plural(n, { one: '# patient', other: '# patients' })))).toEqual([
        'لا مرضى',
        'مريض واحد',
        'مريضان',
        '3 مرضى',
        '11 مريضًا',
        '100 مريض',
      ]);
      expect(t('Not translated yet')).toBe(`${LRI}Not translated yet${PDI}`);
    } finally {
      (Intl as unknown as Record<string, unknown>).PluralRules = real;
    }
    expect([0, 1, 2, 5, 11, 100].map((n) => pluralCategory('ar', n))).toEqual([0, 1, 2, 5, 11, 100].map((n) => new real('ar').select(n)));
  });

  it('Arabic: <T> with the marker’s message, and a clinical value held left to right', () => {
    setLanguage('ar', AR);
    const screen = render(
      <Text>
        <T message="No link? Send this code to the bot: <0>{code}</0>" values={{ code: '4821' }} components={[<Text key="c" />]}>
          No link? Send this code to the bot: <Text>{'4821'}</Text>
        </T>
        <Clinical>1.5 mg/kg</Clinical>
      </Text>,
    );
    const drawn = collect(screen.toJSON() as Json);
    expect(drawn).toContain(`${LRI}1.5 mg/kg${PDI}`);
    expect(stripIsolates(drawn)).toBe('لا يوجد رابط؟ أرسل هذا الرمز إلى البوت: 48211.5 mg/kg');
    // The phone draws no web element for a clinical value.
    expect(JSON.stringify(screen.toJSON())).not.toContain('bdi');
  });

  it('clinical numbers and dates are the same in every language', () => {
    for (const lang of ['en', 'ar', 'de'] as const) {
      setLanguage(lang, {});
      expect(clinicalNumber(1.5)).toBe('1.5');
      // Arabic names the month from the organization's set (Q21); digits are Latin everywhere.
      expect(stripIsolates(clinicalDate('2026-03-04'))).toBe(lang === 'ar' ? '4 مارس 2026' : '4 Mar 2026');
      // Typed numbers: the one reader (visits/typedNumber.ts) reads the same in every language.
      expect(readTypedNumber('1,5')).toEqual({ ok: true, value: 1.5 });
      expect(readTypedNumber('١٫٥')).toEqual({ ok: true, value: 1.5 });
      expect(readTypedNumber('1.500')).toMatchObject({ ok: false, unclear: true });
    }
  });
});

type Json = null | string | { children?: Json[] | null } | Json[];
function collect(node: Json): string {
  if (node === null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(collect).join('');
  return (node.children ?? []).map(collect).join('');
}
