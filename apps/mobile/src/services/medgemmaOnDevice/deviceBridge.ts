// apps/mobile/src/services/medgemmaOnDevice/deviceBridge.ts
//
// The native MedGemmaDevice module (android MedGemmaDeviceModule.kt, ios MedGemmaDevice.swift):
// memory, thermal state, the model folder and a streamed sha-256 (docs/features/medgemma/
// on-device-d1.md). Absent (jest, an old build): the feature is off.

import { NativeModules, Platform } from 'react-native';
import type { PhoneMemory } from '../../utils/medgemma/onDevice';

export interface HashResult {
  sha256: string;
  bytes: number;
  ms: number;
}

interface MedGemmaDeviceNative {
  getConstants?: () => { betaEnabled?: boolean; isSimulator?: boolean };
  betaEnabled?: boolean;
  isSimulator?: boolean;
  modelDir(): Promise<string>;
  memory(): Promise<PhoneMemory & { source?: string; thresholdBytes?: number }>;
  thermal(): Promise<string>;
  hashFile(path: string): Promise<HashResult>;
  importFile(sourceUri: string, destPath: string): Promise<HashResult>;
  excludeFromBackup(path: string): Promise<boolean>;
}

function native(): MedGemmaDeviceNative | null {
  return (NativeModules.MedGemmaDevice as MedGemmaDeviceNative | undefined) ?? null;
}

function constants(): { betaEnabled?: boolean; isSimulator?: boolean } {
  const m = native();
  if (!m) return {};
  return m.getConstants ? m.getConstants() : { betaEnabled: m.betaEnabled, isSimulator: m.isSimulator };
}

/** On in test builds only (debug, TestFlight, internal APKs); never in store builds. */
export function onDeviceBetaEnabled(): boolean {
  return constants().betaEnabled === true;
}

export function isSimulator(): boolean {
  return constants().isSimulator === true;
}

export function onDevicePlatform(): 'android' | 'ios' {
  return Platform.OS === 'ios' ? 'ios' : 'android';
}

function need(): MedGemmaDeviceNative {
  const m = native();
  if (!m) throw new Error('MedGemma on this phone is not in this build');
  return m;
}

export const deviceBridge = {
  modelDir: () => need().modelDir(),
  memory: () => need().memory(),
  thermal: () => need().thermal(),
  hashFile: (path: string) => need().hashFile(path),
  importFile: (sourceUri: string, destPath: string) => need().importFile(sourceUri, destPath),
  excludeFromBackup: (path: string) => need().excludeFromBackup(path),
};
