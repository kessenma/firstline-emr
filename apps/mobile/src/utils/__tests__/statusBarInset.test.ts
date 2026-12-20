// apps/mobile/src/utils/__tests__/statusBarInset.test.ts
import { androidStatusBarInset } from '../statusBarInset';

describe('androidStatusBarInset', () => {
  test('Android leaves the status bar its room', () => {
    expect(androidStatusBarInset('android', 24)).toBe(24);
    expect(androidStatusBarInset('android', 52.5)).toBe(52.5);
  });

  test('iPhone adds nothing: its SafeAreaView already keeps clear of the status bar', () => {
    expect(androidStatusBarInset('ios', 59)).toBe(0);
    expect(androidStatusBarInset('ios', 0)).toBe(0);
  });

  test('no inset to give (under the demo banner, or not measured yet) adds nothing', () => {
    expect(androidStatusBarInset('android', 0)).toBe(0);
    expect(androidStatusBarInset('android', undefined)).toBe(0);
    expect(androidStatusBarInset('android', null)).toBe(0);
    expect(androidStatusBarInset('android', Number.NaN)).toBe(0);
    expect(androidStatusBarInset('android', -8)).toBe(0);
  });
});
