// The language row of Settings (LanguagePicker.tsx, LanguageRow.tsx), drawn for real.
// Translations come from two small catalogs written here; the marker does not run in
// tests, so `Screen` below looks its text up the way a marked screen does.
import React from 'react';
import { Alert, I18nManager, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { FSI, PDI, stripIsolates } from '@firstline/shared/i18n';
import { __t } from '@firstline/shared/i18n/auto';
import { LanguagePicker } from '../LanguagePicker';

type Json = Record<string, unknown>;

const mockPhone = {
  storage: new Map<string, string>(),
  marked: false,
  profile: null as Json | null,
  profileListeners: new Set<() => void>(),
  rowLoaded: false,
  status: {} as Json,
};

jest.mock('../../utils/mmkv', () => ({
  storage: {
    getString: (key: string) => mockPhone.storage.get(key),
    set: (key: string, value: string) => {
      mockPhone.storage.set(key, String(value));
    },
    remove: (key: string) => {
      mockPhone.storage.delete(key);
    },
  },
}));
jest.mock('../../services/OrgProfileService', () => {
  let snapshot = { profile: mockPhone.profile, logoUri: null };
  return {
    orgProfileStore: {
      getSnapshot: () => {
        if (snapshot.profile !== mockPhone.profile) snapshot = { profile: mockPhone.profile, logoUri: null };
        return snapshot;
      },
      subscribe: (listener: () => void) => {
        mockPhone.profileListeners.add(listener);
        return () => mockPhone.profileListeners.delete(listener);
      },
    },
  };
});
jest.mock('../buildMark', () => ({ buildIsMarked: () => mockPhone.marked }));
jest.mock('../device', () => ({ deviceLanguageTags: () => ['en-US'] }));
jest.mock('../catalogs', () => ({
  CARRIED_LANGUAGES: ['en', 'ar', 'de'],
  bundledCatalog: (lang: string) =>
    lang === 'ar' ? { Save: 'حفظ', Language: 'اللغة' } : lang === 'de' ? { Save: 'Speichern', Language: 'Sprache' } : null,
  reviewStatusFile: () => mockPhone.status,
}));
jest.mock('../LanguageRow', () => {
  mockPhone.rowLoaded = true;
  return jest.requireActual('../LanguageRow');
});
jest.mock('../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

function setProfile(profile: Json | null) {
  act(() => {
    mockPhone.profile = profile;
    mockPhone.profileListeners.forEach((listener) => listener());
  });
}

/** A screen as the build marks it: its text is looked up each time it is drawn. */
function Screen() {
  const { useLanguageState } = require('../index') as typeof import('../index');
  useLanguageState();
  return <Text testID="screen">{__t('Save')}</Text>;
}

const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
const allowRTL = jest.spyOn(I18nManager, 'allowRTL').mockImplementation(() => undefined);
const forceRTL = jest.spyOn(I18nManager, 'forceRTL').mockImplementation(() => undefined);

beforeEach(() => {
  alert.mockClear();
  allowRTL.mockClear();
  forceRTL.mockClear();
});

// The tests below are one run of the app, in order: the store keeps its language between them.
describe('the language row', () => {
  it('an English-only build draws nothing and does not even load the row or the store', () => {
    mockPhone.marked = false;
    mockPhone.profile = { uiLanguages: ['en', 'ar', 'de'] };
    const screen = render(<LanguagePicker />);
    expect(screen.toJSON()).toBeNull();
    expect(mockPhone.rowLoaded).toBe(false);
    screen.unmount();
  });

  it('a build with languages draws nothing while the server offers English only or says nothing', () => {
    mockPhone.marked = true;
    mockPhone.profile = null;
    const screen = render(<LanguagePicker />);
    expect(screen.toJSON()).toBeNull();
    setProfile({ displayName: 'An older server' });
    expect(screen.toJSON()).toBeNull();
    setProfile({ uiLanguages: ['en'] });
    expect(screen.toJSON()).toBeNull();
    // The server starts to offer languages: the row appears without a restart.
    setProfile({ uiLanguages: ['en', 'ar', 'de'] });
    expect(screen.getByText('Language')).toBeTruthy();
    screen.unmount();
  });

  it('names each language in that language, with its draft note, each held in its own direction', () => {
    const screen = render(<LanguagePicker />);
    const drawn = JSON.stringify(screen.toJSON());
    for (const text of ['English', 'العربية', 'Deutsch', 'Entwurf, noch nicht geprüft', 'مسودة، لم تُراجع بعد']) {
      expect(drawn).toContain(`${FSI}${text}${PDI}`);
    }
    // English is the source and is never a draft.
    expect(stripIsolates(drawn).match(/Entwurf|مسودة/g)).toHaveLength(2);
    screen.unmount();
  });

  it('a language the review tool has cleared loses its draft note', () => {
    mockPhone.status = { languages: { de: { draft: false } } };
    const screen = render(<LanguagePicker />);
    const drawn = stripIsolates(JSON.stringify(screen.toJSON()));
    expect(drawn).not.toContain('Entwurf');
    expect(drawn).toContain('مسودة');
    mockPhone.status = {};
    screen.unmount();
  });

  it('German picked: stored, the next text drawn is German, one notice, direction left as it is', () => {
    const screen = render(
      <>
        <Screen />
        <LanguagePicker />
      </>,
    );
    expect(screen.getByTestId('screen').props.children).toBe('Save');
    fireEvent.press(screen.getByText(`${FSI}Deutsch${PDI}`));
    expect(mockPhone.storage.get('ui_language')).toBe('de');
    expect(screen.getByTestId('screen').props.children).toBe('Speichern');
    expect(alert).toHaveBeenCalledTimes(1);
    expect(forceRTL.mock.calls).toEqual([[false]]);
    expect(allowRTL.mock.calls).toEqual([[false]]);
    screen.unmount();
  });

  it('Arabic picked: stored, Arabic text, right to left asked for the next start, one notice', () => {
    const screen = render(
      <>
        <Screen />
        <LanguagePicker />
      </>,
    );
    expect(screen.getByTestId('screen').props.children).toBe('Speichern');
    fireEvent.press(screen.getByText(`${FSI}العربية${PDI}`));
    expect(mockPhone.storage.get('ui_language')).toBe('ar');
    expect(mockPhone.storage.get('ui_direction_asked')).toBe('rtl');
    expect(screen.getByTestId('screen').props.children).toBe('حفظ');
    expect(forceRTL.mock.calls).toEqual([[true]]);
    expect(allowRTL.mock.calls).toEqual([[true]]);
    expect(alert).toHaveBeenCalledTimes(1);
    // Pressing the language in use again does nothing.
    fireEvent.press(screen.getByText(`${FSI}العربية${PDI}`));
    expect(alert).toHaveBeenCalledTimes(1);
    screen.unmount();
  });

  it('back to English: stored, English text, left to right asked for, one notice', () => {
    const screen = render(
      <>
        <Screen />
        <LanguagePicker />
      </>,
    );
    fireEvent.press(screen.getByText(`${FSI}English${PDI}`));
    expect(mockPhone.storage.get('ui_language')).toBe('en');
    expect(mockPhone.storage.get('ui_direction_asked')).toBe('ltr');
    expect(screen.getByTestId('screen').props.children).toBe('Save');
    expect(forceRTL.mock.calls).toEqual([[false]]);
    expect(alert).toHaveBeenCalledTimes(1);
    screen.unmount();
  });

  it('the server stops offering languages: the row goes away', () => {
    const screen = render(<LanguagePicker />);
    expect(screen.toJSON()).not.toBeNull();
    setProfile({ uiLanguages: ['en'] });
    expect(screen.toJSON()).toBeNull();
    screen.unmount();
  });
});
