// src/whatsNew/testBuild.ts
//
// Is this a test build? Test builds show the changelog's `[Unreleased]` section as "In testing"
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W3, Q3); App Store builds never.
//
// How the install is told apart, read in react-native-device-info 15.0.1:
// - iOS: `getInstallerPackageNameSync()` answers from `EnvironmentUtil.currentAppEnvironment`
//   (ios/RNDeviceInfo/EnvironmentUtil.m): "TestFlight" when the App Store receipt is a sandbox
//   receipt, "Other" on a simulator or when the app carries an embedded.mobileprovision (ad hoc
//   and development installs), "AppStore" otherwise. Only "AppStore" is a store build here.
// - Android: the package name of the installer ("com.android.vending" for Google Play,
//   "unknown" for adb). Play's testing tracks install through Play as well, so there is no clear
//   test signal: a release build counts as a store build however it was installed.
// - Development builds (`__DEV__`) are test builds on both.
// When the answer can't be read the build counts as a store build, so App Store users never
// see unreleased lines by mistake.

export const IOS_TEST_INSTALLERS: readonly string[] = ['TestFlight', 'Other'];

export function isTestBuild(input: { dev: boolean; os: string; installer: string | null | undefined }): boolean {
  if (input.dev) return true;
  if (input.os === 'ios') return typeof input.installer === 'string' && IOS_TEST_INSTALLERS.includes(input.installer);
  return false;
}

let cached: boolean | null = null;

/** This app's answer, read once. react-native-device-info is loaded on first use (jest has no native half). */
export function thisIsATestBuild(): boolean {
  if (cached !== null) return cached;
  const dev = typeof __DEV__ !== 'undefined' && __DEV__ === true;
  let installer: string | null = null;
  let os = 'unknown';
  try {
    os = require('react-native').Platform.OS;
    if (!dev && os === 'ios') {
      installer = require('react-native-device-info').default.getInstallerPackageNameSync();
    }
  } catch {
    installer = null;
  }
  cached = isTestBuild({ dev, os, installer });
  return cached;
}

/** Tests only: read the device again next time. */
export function _forgetTestBuild(): void {
  cached = null;
}
