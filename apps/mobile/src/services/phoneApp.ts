// apps/mobile/src/services/phoneApp.ts
//
// The header this app states its build in on the requests it already sends (PRG10):
//   X-Firstline-App: ios/1.0.142 (143)
// The server keeps the latest per sign-in for the admin's Phone Builds list, and its sync token
// route answers "update required" when the build is below the server's minimum
// (services/updateRequired.ts). Only the platform, the app version and the build number: the
// same facts the push registration already sends.

import { Platform } from 'react-native';
import { PHONE_APP_HEADER, phoneAppHeaderValue } from '@firstline/shared/version';

let cached: Record<string, string> | null = null;

/**
 * react-native-device-info, loaded on first use: the request helpers import this module, and
 * importing the device module where its native half is missing (unit tests) throws.
 */
function deviceVersion(): { version: string; build: string } | null {
  try {
    const DeviceInfo = require('react-native-device-info').default;
    return { version: DeviceInfo.getVersion(), build: DeviceInfo.getBuildNumber() };
  } catch {
    return null;
  }
}

/** The header as an object to spread into a request's headers; empty when it can't be read. */
export function phoneAppHeaders(): Record<string, string> {
  if (cached) return cached;
  const device = deviceVersion();
  const value = device ? phoneAppHeaderValue(Platform.OS, device.version, device.build) : null;
  cached = value ? { [PHONE_APP_HEADER]: value } : {};
  return cached;
}

/** Tests only: read the device again next time. */
export function _forgetPhoneAppHeaders(): void {
  cached = null;
}
