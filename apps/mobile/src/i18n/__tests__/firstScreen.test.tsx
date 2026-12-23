// The first screen is drawn in the stored language: no frame in English first.
//
// This file loads the store the way App.tsx does (`startLanguage()` while the file loads)
// and then draws a screen whose text is looked up the way the build marks it.
import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { LRI, PDI, getLanguage, isRtl, plural, stripIsolates } from '@firstline/shared/i18n';
import { __t } from '@firstline/shared/i18n/auto';
import { Clinical } from '@firstline/shared/i18n/react';
import { startLanguage } from '../index';

jest.mock('../../utils/mmkv', () => ({
  storage: {
    getString: (key: string) => (key === 'ui_language' ? 'ar' : undefined),
    set: () => undefined,
    remove: () => undefined,
  },
}));
jest.mock('../../services/OrgProfileService', () => ({
  orgProfileStore: {
    getSnapshot: () => ({ profile: { uiLanguages: ['en', 'ar', 'de'] }, logoUri: null }),
    subscribe: () => () => undefined,
  },
}));
jest.mock('../buildMark', () => ({ buildIsMarked: () => true }));
jest.mock('../device', () => ({ deviceLanguageTags: () => ['en-US'] }));
jest.mock('../catalogs', () => ({
  CARRIED_LANGUAGES: ['en', 'ar', 'de'],
  bundledCatalog: (lang: string) =>
    lang === 'ar'
      ? {
          Save: 'حفظ',
          'Dose: {dose}': 'الجرعة: {dose}',
          '{count, plural, one {# patient} other {# patients}}':
            '{count, plural, zero {لا مرضى} one {مريض واحد} two {مريضان} few {# مرضى} many {# مريضًا} other {# مريض}}',
        }
      : null,
  reviewStatusFile: () => ({}),
}));

const fetchSpy = jest.fn();
const realFetch = global.fetch;
global.fetch = fetchSpy as unknown as typeof fetch;

// The phone's engine has neither (spike S3). They are gone before the language starts, so
// nothing in the start or in the first frame can lean on them.
const intl = Intl as unknown as Record<string, unknown>;
const realPluralRules = intl.PluralRules;
const realLocale = intl.Locale;
intl.PluralRules = undefined;
intl.Locale = undefined;

// As in App.tsx: after the imports, before any component exists.
const started = startLanguage();

afterAll(() => {
  global.fetch = realFetch;
  intl.PluralRules = realPluralRules;
  intl.Locale = realLocale;
});

describe('the first screen', () => {
  it('the language was set while the file loaded, from storage alone', () => {
    expect(started).toEqual({ lang: 'ar', from: 'choice' });
    expect(getLanguage()).toBe('ar');
    expect(isRtl()).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('the plural rules are in place at once, on an engine without Intl.PluralRules', () => {
    expect(intl.PluralRules).toBeUndefined();
    const forms = [0, 1, 2, 3, 11, 100].map((n) => stripIsolates(plural(n, { one: '# patient', other: '# patients' })));
    expect(forms).toEqual(['لا مرضى', 'مريض واحد', 'مريضان', '3 مرضى', '11 مريضًا', '100 مريض']);
  });

  it('is Arabic from its first frame and never shows English', async () => {
    const frames: string[] = [];
    function FirstScreen() {
      const text = __t('Save');
      frames.push(text);
      return (
        <Text>
          {text} {__t('Dose: {dose}', { dose: '1.5 mg' })} <Clinical>1.5 mg/kg</Clinical>
        </Text>
      );
    }
    const screen = render(<FirstScreen />);
    // Let anything that was put off run: nothing may change the text after the first frame.
    await act(async () => {
      await Promise.resolve();
    });
    expect(frames.length).toBeGreaterThan(0);
    expect(new Set(frames)).toEqual(new Set(['حفظ']));
    // A value inside the Arabic sentence and a clinical value are held left to right.
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn).toContain(`الجرعة: ${LRI}1.5 mg${PDI}`);
    expect(drawn).toContain(LRI);
    expect(drawn).toContain('1.5 mg/kg');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
