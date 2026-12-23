// The device's own languages (device.ts): where each platform keeps them.
export {};

const mockNative = {
  os: 'ios',
  settings: {} as Record<string, unknown>,
  localeIdentifier: undefined as unknown,
  settingsThrow: false,
};

jest.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockNative.os;
    },
  },
  Settings: {
    get: (key: string) => {
      if (mockNative.settingsThrow) throw new Error('no settings');
      return mockNative.settings[key];
    },
  },
  I18nManager: { getConstants: () => ({ isRTL: false, doLeftAndRightSwapInRTL: true, localeIdentifier: mockNative.localeIdentifier }) },
}));

const { deviceLanguageTags } = require('../device') as typeof import('../device');

beforeEach(() => {
  mockNative.os = 'ios';
  mockNative.settings = {};
  mockNative.localeIdentifier = undefined;
  mockNative.settingsThrow = false;
});

describe('deviceLanguageTags', () => {
  it('iOS: the system’s list of preferred languages, in order', () => {
    mockNative.settings = { AppleLanguages: ['ar-JO', 'en-JO'], AppleLocale: 'en_JO' };
    expect(deviceLanguageTags()).toEqual(['ar-JO', 'en-JO']);
  });

  it('iOS: nothing readable gives an empty list', () => {
    expect(deviceLanguageTags()).toEqual([]);
    mockNative.settings = { AppleLanguages: 'ar-JO' };
    expect(deviceLanguageTags()).toEqual([]);
    mockNative.settings = { AppleLanguages: ['de-DE', 7, null] };
    expect(deviceLanguageTags()).toEqual(['de-DE']);
    mockNative.settingsThrow = true;
    expect(deviceLanguageTags()).toEqual([]);
  });

  it('Android: the locale React Native reports', () => {
    mockNative.os = 'android';
    mockNative.settings = { AppleLanguages: ['de-DE'] };
    mockNative.localeIdentifier = 'ar_EG';
    expect(deviceLanguageTags()).toEqual(['ar_EG']);
    mockNative.localeIdentifier = undefined;
    expect(deviceLanguageTags()).toEqual([]);
    mockNative.localeIdentifier = '';
    expect(deviceLanguageTags()).toEqual([]);
  });
});
