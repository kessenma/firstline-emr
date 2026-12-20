// apps/mobile/src/services/deviceId.ts
// This phone's id, as stamped on anesthesia entries and sent with a change of who is charting
// (plan D2, D8). Read once from the device and kept for the app's lifetime.
import DeviceInfo from 'react-native-device-info';

let cached: string | null = null;

export async function getDeviceId(): Promise<string> {
  if (cached) return cached;
  try {
    cached = await DeviceInfo.getUniqueId();
  } catch {
    cached = 'unknown-device';
  }
  return cached || 'unknown-device';
}
