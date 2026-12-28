import DeviceInfo from 'react-native-device-info';
import { formatAppVersion } from '../utils/appVersion';

export function useAppVersion() {
  const version = DeviceInfo.getVersion();
  const buildNumber = DeviceInfo.getBuildNumber();
  return {
    version,
    buildNumber,
    /** "1.0.141 (142)": the marketing version, then the build number. */
    displayVersion: formatAppVersion(version, buildNumber),
  };
}
