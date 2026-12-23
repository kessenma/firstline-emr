// The first screen is drawn in the stored language: no frame in English first.
//
// This file loads the store the way App.tsx does (`startLanguage()` while the file loads)
// and then draws a screen whose text is looked up the way the build marks it.
import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { LRI, PDI, getLanguage, isRtl } from '@firstline/shared/i18n';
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
  bundledCatalog: (lang: string) => (lang === 'ar' ? { Save: 'حفظ', 'Dose: {dose}': 'الجرعة: {dose}' } : null),
  reviewStatusFile: () => ({}),
}));

const fetchSpy = jest.fn();
const realFetch = global.fetch;
global.fetch = fetchSpy as unknown as typeof fetch;

// As in App.tsx: after the imports, before any component exists.
const started = startLanguage();

afterAll(() => {
  global.fetch = realFetch;
});

describe('the first screen', () => {
  it('the language was set while the file loaded, from storage alone', () => {
    expect(started).toEqual({ lang: 'ar', from: 'choice' });
    expect(getLanguage()).toBe('ar');
    expect(isRtl()).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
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
