// Settings on the phone: the language row is there only when the build has languages AND the
// server the phone points at offers more than English (docs/features/languages).
//
// Real here: the Settings sheet, the row, the language store, the profile store and the
// profile reader. The profile is what a server sends, put into the phone's storage as the
// profile store caches it, so it travels the same way as on a phone that starts offline.
// Stand-ins: the phone's storage, the build (marks or not, and its build constant), and the
// parts of Settings this test is not about.
import type { ReactNode } from 'react';

export {};

type Json = Record<string, unknown>;

const SERVER = 'https://clinic.example.org';
const NAME = '__FIRSTLINE_UI_LANGUAGES__';

const mockPhone = { storage: new Map<string, string>(), marked: true };

jest.mock('../../../config', () => ({ getBaseUrl: () => 'https://clinic.example.org', setServerServices: jest.fn() }));
jest.mock('../../../utils/mmkv', () => ({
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
jest.mock('../../../utils/storage', () => ({ storage: jest.requireMock('../../../utils/mmkv').storage }));
jest.mock('../../../i18n/buildMark', () => ({ buildIsMarked: () => mockPhone.marked }));
jest.mock('../../../i18n/device', () => ({ deviceLanguageTags: () => ['en-US'] }));

jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { accountType: 'Nurse', isAdmin: false }, startDataSync: jest.fn() }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../components/BottomSheet', () => {
  const { Text, View } = require('react-native');
  return {
    BottomSheet: ({ visible, title, children }: { visible: boolean; title: string; children: ReactNode }) => {
      const R = require('react');
      return visible ? R.createElement(View, null, R.createElement(Text, null, title), children) : null;
    },
  };
});
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ dispatch: jest.fn() }),
  useFocusEffect: jest.fn(),
  CommonActions: { navigate: (payload: unknown) => ({ type: 'NAVIGATE', payload }) },
}));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../components/DataSettingsOnboardingSheet', () => ({ DataSettingsOnboardingSheet: () => null }));
jest.mock('../../../components/AccountSwitcher', () => ({ AccountSwitcher: () => null }));
jest.mock('../../../components/DeviceRegistration', () => ({ DeviceRegistration: () => null }));
jest.mock('../../../components/StaffBotCard', () => ({ StaffBotCard: () => null }));
jest.mock('../../../components/my-cases/TimeDisplaySetting', () => ({ TimeDisplaySetting: () => null }));
jest.mock('../../../components/ServerSwitcher', () => ({ ServerSwitcher: () => null }));
jest.mock('../../../components/ui/NetworkModeSwitch', () => ({ NetworkModeSwitch: () => null }));
jest.mock('../../../components/ui/ToggleSwitch', () => ({ ToggleSwitch: () => null }));
jest.mock('../../../hooks/usePatientDataNetworkMode', () => ({
  usePatientDataNetworkMode: () => ({ wifiOnly: true, setWifiOnly: jest.fn() }),
}));
jest.mock('../../../hooks/useTranslationModelWifiOnly', () => ({
  useTranslationModelWifiOnly: () => ({ wifiOnly: true, setWifiOnly: jest.fn() }),
}));
jest.mock('../../../hooks/usePatientChartViewPreference', () => ({
  usePatientChartViewPreference: () => ({ chartView: 'tabs', setChartView: jest.fn() }),
}));
jest.mock('../../../hooks/useCallTranscriptionMode', () => ({
  useCallTranscriptionMode: () => ({ mode: 'off', setMode: jest.fn() }),
}));
jest.mock('../../../hooks/useUnitSystem', () => ({ useUnitSystem: () => ({ unitSystem: 'metric', setUnitSystem: jest.fn() }) }));
jest.mock('../../../hooks/useDisplayFormats', () => ({
  useDisplayFormats: () => ({ formats: { number: 'point', date: 'month', time: '24h' }, setFormats: jest.fn() }),
}));
jest.mock('../../../native/NativeCallTranscription', () => ({
  // Never answers, so the test has no state change after it ends.
  CallTranscription: { isSupported: () => new Promise(() => {}) },
}));
jest.mock('../../../hooks/useAppVersion', () => ({ useAppVersion: () => ({ displayVersion: 'v0' }) }));
jest.mock('../../../hooks/useNotificationPreferences', () => ({
  useNotificationPreferences: () => ({
    prefs: {
      pushEnabled: true,
      notifyInternalMessages: true,
      notifyPatientMessages: true,
      notifyPatientActions: true,
      notifyCalls: true,
      quietHoursEnabled: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      quietHoursTimezone: 'UTC',
    },
    updatePref: jest.fn(),
  }),
}));
jest.mock('../../../hooks/useServerInfo', () => ({ useServerInfo: () => ({ applePush: false }) }));

// What GET /api/org/profile answers on a server with the setting unset (taken from a real
// run of the route), and the same with UI_LANGUAGES=en,ar,de.
const ENGLISH_ONLY: Json = {
  name: null,
  displayName: 'Firstline',
  shortName: 'Firstline',
  contactEmail: null,
  contactPhone: null,
  website: null,
  logoHash: null,
  logoUrls: null,
  primaryColor: null,
  secondaryColor: null,
  brandPatientPages: false,
  showPoweredBy: true,
  staffDocumentVersions: { staff_terms: null, staff_privacy: null },
  services: { powersync: null, livekit: null },
  phoneCodeList: 'common',
  blockScreenshots: true,
  betaFeatures: [],
  dataShape: 1,
};
const withLanguages = (uiLanguages: unknown): Json => {
  const { dataShape, ...rest } = ENGLISH_ONLY;
  return { ...rest, uiLanguages, dataShape };
};

interface Phone {
  /** The build has marks (the marker ran when the bundle was made). */
  marked: boolean;
  /** The build constant; undefined: not told. */
  constant: string | undefined;
  /** The server's answer as the phone has cached it; null: no profile yet. */
  profile: Json | null;
}

type Drawn = null | string | { type?: string; children?: Drawn[] | null } | Drawn[];

/** Every text on screen, one drawn Text per entry, top to bottom. */
function textsOf(node: Drawn, out: string[] = []): string[] {
  if (node === null) return out;
  if (typeof node === 'string') {
    out.push(node);
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((child) => textsOf(child, out));
    return out;
  }
  const children = node.children ?? [];
  if (node.type === 'Text') {
    const flat = (n: Drawn): string =>
      n === null ? '' : typeof n === 'string' ? n : Array.isArray(n) ? n.map(flat).join('') : (n.children ?? []).map(flat).join('');
    out.push(children.map(flat).join(''));
    return out;
  }
  children.forEach((child) => textsOf(child, out));
  return out;
}

/** A fresh start of the app on such a phone, with Settings open. */
function settings(phone: Phone) {
  jest.resetModules();
  mockPhone.marked = phone.marked;
  mockPhone.storage.clear();
  if (phone.profile) {
    mockPhone.storage.set(
      `@fajr_emr:orgProfile:${SERVER}`,
      JSON.stringify({ profile: phone.profile, logoFile: null, logoHash: null, fetchedAt: 1 }),
    );
  }
  if (phone.constant === undefined) delete (globalThis as Json)[NAME];
  else (globalThis as Json)[NAME] = phone.constant;

  const React = require('react') as typeof import('react');
  // The entry without hooks of its own: it is loaded anew inside each test.
  const { render } = require('@testing-library/react-native/pure') as typeof import('@testing-library/react-native');
  // As App.tsx does while it loads.
  (require('../../../i18n') as typeof import('../../../i18n')).startLanguage();
  const { SettingsSheet } = require('../SettingsSheet') as typeof import('../SettingsSheet');
  const { FSI, PDI } = require('@firstline/shared/i18n') as typeof import('@firstline/shared/i18n');
  const view = render(React.createElement(SettingsSheet, { visible: true, onClose: () => undefined }));
  const texts = textsOf(view.toJSON() as Drawn);
  const named = (name: string) => texts.includes(`${FSI}${name}${PDI}`);
  const drawn = {
    texts,
    row: texts.includes('Language'),
    languages: ['English', 'العربية', 'Deutsch'].filter(named),
  };
  view.unmount();
  return drawn;
}

afterEach(() => {
  delete (globalThis as Json)[NAME];
});

const ALL = withLanguages(['en', 'ar', 'de']);

describe('the language row in Settings', () => {
  it('a build with languages and a profile that offers en, ar, de: the row is there, three languages', () => {
    const drawn = settings({ marked: true, constant: 'en,ar,de', profile: ALL });
    expect(drawn.row).toBe(true);
    expect(drawn.languages).toEqual(['English', 'العربية', 'Deutsch']);
    // It sits in Appearance, after Units; the rest of Settings is drawn as always.
    expect(drawn.texts.indexOf('Language')).toBeGreaterThan(drawn.texts.indexOf('Units'));
    expect(drawn.texts.indexOf('Language')).toBeLessThan(drawn.texts.indexOf('CONSULTATIONS'));
  });

  it('the same build, a profile of a server with the setting unset: no row', () => {
    const drawn = settings({ marked: true, constant: 'en,ar,de', profile: ENGLISH_ONLY });
    expect(drawn.row).toBe(false);
    expect(drawn.languages).toEqual([]);
  });

  it('the same build, a profile that offers English only: no row', () => {
    expect(settings({ marked: true, constant: 'en,ar,de', profile: withLanguages(['en']) }).row).toBe(false);
  });

  it('the same build, no profile yet (first start, or a server that could not be reached): no row', () => {
    expect(settings({ marked: true, constant: 'en,ar,de', profile: null }).row).toBe(false);
  });

  it('a build without languages, a profile that offers three: no row', () => {
    const drawn = settings({ marked: false, constant: 'en', profile: ALL });
    expect(drawn.row).toBe(false);
    expect(drawn.languages).toEqual([]);
  });

  it('a build made for English and German, a profile that offers three: the row lists two', () => {
    const drawn = settings({ marked: true, constant: 'en,de', profile: ALL });
    expect(drawn.row).toBe(true);
    expect(drawn.languages).toEqual(['English', 'Deutsch']);
  });

  it('a build with languages, a profile that offers German: the row lists two', () => {
    const drawn = settings({ marked: true, constant: 'en,ar,de', profile: withLanguages(['en', 'de']) });
    expect(drawn.languages).toEqual(['English', 'Deutsch']);
  });

  it('a profile with a broken or hostile list: no row', () => {
    for (const uiLanguages of ['en,ar,de', { ar: true }, ['AR', 'fr', 7, null], [['ar', 'de']], 42]) {
      expect(settings({ marked: true, constant: 'en,ar,de', profile: withLanguages(uiLanguages) }).row).toBe(false);
    }
  });

  it('with no row, Settings shows the same texts whatever the build and the profile', () => {
    const plain = settings({ marked: false, constant: undefined, profile: null }).texts;
    expect(plain).toContain('Units');
    for (const phone of [
      { marked: false, constant: 'en', profile: ALL },
      { marked: true, constant: 'en,ar,de', profile: ENGLISH_ONLY },
      { marked: true, constant: 'en,ar,de', profile: null },
    ]) {
      expect(settings(phone).texts).toEqual(plain);
    }
    // And with the row, only the row is added.
    const withRow = settings({ marked: true, constant: 'en,ar,de', profile: ALL }).texts;
    const added = withRow.filter((text) => !plain.includes(text));
    expect(added[0]).toBe('Language');
    expect(withRow.filter((text) => !added.includes(text))).toEqual(plain);
  });
});
