import { shouldCover } from '../privacyCover';

describe('shouldCover', () => {
  it('iOS: covers as soon as the app is not active, when someone is signed in', () => {
    expect(shouldCover({ appState: 'inactive', signedIn: true, platform: 'ios' })).toBe(true);
    expect(shouldCover({ appState: 'background', signedIn: true, platform: 'ios' })).toBe(true);
    expect(shouldCover({ appState: 'active', signedIn: true, platform: 'ios' })).toBe(false);
    expect(shouldCover({ appState: 'inactive', signedIn: false, platform: 'ios' })).toBe(false);
  });

  it('Android 13+: no cover (recents screenshot is off natively)', () => {
    expect(
      shouldCover({ appState: 'background', signedIn: true, platform: 'android', androidApi: 35 }),
    ).toBe(false);
    expect(
      shouldCover({ appState: 'background', signedIn: true, platform: 'android', androidApi: 33 }),
    ).toBe(false);
  });

  it('older Android: covers in the background only', () => {
    expect(
      shouldCover({ appState: 'background', signedIn: true, platform: 'android', androidApi: 31 }),
    ).toBe(true);
    expect(
      shouldCover({ appState: 'inactive', signedIn: true, platform: 'android', androidApi: 31 }),
    ).toBe(false);
  });
});
