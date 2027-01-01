// apps/mobile/src/i18n/device.ts
//
// The languages the phone itself is set to, most wanted first. Read from what React Native
// already holds at start: no package, no network, no waiting.
//
//   iOS      the system's list of preferred languages (`AppleLanguages`), e.g. ["ar-JO", "en-JO"]
//   Android  the locale React Native reports for the app, e.g. "ar_EG" (one entry)
import { I18nManager, Platform, Settings } from 'react-native';

export function deviceLanguageTags(): string[] {
  try {
    if (Platform.OS === 'ios') {
      const list: unknown = Settings.get('AppleLanguages');
      return Array.isArray(list) ? list.filter((tag): tag is string => typeof tag === 'string') : [];
    }
    const tag: unknown = I18nManager.getConstants().localeIdentifier;
    return typeof tag === 'string' && tag !== '' ? [tag] : [];
  } catch {
    return [];
  }
}
