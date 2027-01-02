// Test builds show `[Unreleased]` as "In testing" (W3, Q3). What react-native-device-info 15.0.1
// answers, read in its ios/RNDeviceInfo/EnvironmentUtil.m: "AppStore", "TestFlight" (a sandbox
// receipt) or "Other" (a simulator, or an embedded.mobileprovision: ad hoc and development
// installs). Android gives the installer's package name, which tells no Play testing track apart.
import { Platform } from 'react-native';

let mockInstaller: () => string = () => 'AppStore';
jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: { getInstallerPackageNameSync: () => mockInstaller() },
}));

import { isTestBuild, thisIsATestBuild, _forgetTestBuild } from '../testBuild';

describe('isTestBuild', () => {
  it('development builds are test builds on both', () => {
    expect(isTestBuild({ dev: true, os: 'ios', installer: 'AppStore' })).toBe(true);
    expect(isTestBuild({ dev: true, os: 'android', installer: 'com.android.vending' })).toBe(true);
  });

  it('iOS: TestFlight and other installs are test builds, the App Store is not', () => {
    expect(isTestBuild({ dev: false, os: 'ios', installer: 'TestFlight' })).toBe(true);
    expect(isTestBuild({ dev: false, os: 'ios', installer: 'Other' })).toBe(true);
    expect(isTestBuild({ dev: false, os: 'ios', installer: 'AppStore' })).toBe(false);
  });

  it('iOS: an answer that could not be read counts as the App Store', () => {
    expect(isTestBuild({ dev: false, os: 'ios', installer: 'unknown' })).toBe(false);
    expect(isTestBuild({ dev: false, os: 'ios', installer: null })).toBe(false);
  });

  it('Android release builds are store builds however they were installed', () => {
    for (const installer of ['com.android.vending', 'unknown', 'com.google.android.packageinstaller', null]) {
      expect(isTestBuild({ dev: false, os: 'android', installer })).toBe(false);
    }
  });
});

describe('thisIsATestBuild', () => {
  const realDev = (globalThis as { __DEV__?: boolean }).__DEV__;
  const realOS = Platform.OS;
  const setOS = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

  afterEach(() => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = realDev;
    setOS(realOS);
    _forgetTestBuild();
  });

  function withInstaller(answer: string | (() => string)) {
    mockInstaller = typeof answer === 'function' ? answer : () => answer;
  }

  it('an iOS release build from TestFlight', () => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    setOS('ios');
    withInstaller('TestFlight');
    _forgetTestBuild();
    expect(thisIsATestBuild()).toBe(true);
  });

  it('an iOS release build from the App Store, read once', () => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    setOS('ios');
    const read = jest.fn(() => 'AppStore');
    withInstaller(read);
    _forgetTestBuild();
    expect(thisIsATestBuild()).toBe(false);
    expect(thisIsATestBuild()).toBe(false);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('the device module failing counts as a store build', () => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    setOS('ios');
    withInstaller(() => {
      throw new Error('no native half');
    });
    _forgetTestBuild();
    expect(thisIsATestBuild()).toBe(false);
  });

  it('jest itself is a development run', () => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = true;
    _forgetTestBuild();
    expect(thisIsATestBuild()).toBe(true);
  });
});
