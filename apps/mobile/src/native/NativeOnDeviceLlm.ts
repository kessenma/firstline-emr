// apps/mobile/src/native/NativeOnDeviceLlm.ts
// TypeScript wrapper for the OnDeviceLlm native module: on-phone language models through
// Google's LiteRT-LM (android/.../OnDeviceLlmModule.kt, ios/OnDeviceLlm/OnDeviceLlm.swift). The
// engine logic (one model at a time, memory check, crash marker) is services/onDeviceLlm/engine.ts.

import { NativeModules, Platform } from 'react-native';

export interface NativeMemory {
  totalBytes: number;
  /** Android: ActivityManager's available memory; iOS: what iOS still lets this app allocate.
   * null in the iOS simulator, which has no per-app limit. */
  availableBytes: number | null;
  lowMemory: boolean;
  /** The app's own memory (Android PSS, iOS footprint). */
  appBytes: number | null;
}

export interface NativeLoadResult {
  initMs: number;
  backend: 'gpu' | 'cpu' | 'already_loaded';
}

export interface NativeRunResult {
  text: string;
  totalMs: number;
  firstTokenMs: number;
  prefillTokens?: number;
  decodeTokens?: number;
  decodeTokensPerSecond?: number;
}

interface OnDeviceLlmBridge {
  getConstants?: () => { supported: boolean; debugBuild: boolean; isEmulator?: boolean };
  supported?: boolean;
  debugBuild?: boolean;
  isEmulator?: boolean;
  memory(): Promise<NativeMemory>;
  load(modelPath: string, options: { backend?: 'auto' | 'gpu' | 'cpu'; maxNumTokens?: number }): Promise<NativeLoadResult>;
  run(system: string, user: string, schemaJson: string, maxOutputTokens: number): Promise<NativeRunResult>;
  unload(): Promise<boolean>;
  loadedModel(): Promise<string | null>;
  sha256File(path: string): Promise<string>;
  debugTranscript(): Promise<string | null>;
}

const bridge = NativeModules.OnDeviceLlm as OnDeviceLlmBridge | undefined;

function constants(): { supported: boolean; debugBuild: boolean; isEmulator: boolean } {
  if (!bridge) return { supported: false, debugBuild: false, isEmulator: false };
  const c = bridge.getConstants ? bridge.getConstants() : bridge;
  return { supported: !!c.supported, debugBuild: !!c.debugBuild, isEmulator: !!c.isEmulator };
}

export const OnDeviceLlm = {
  /** The module is in this build and the OS is new enough for LiteRT-LM. */
  isSupported(): boolean {
    return constants().supported;
  },

  isDebugBuild(): boolean {
    return constants().debugBuild;
  },

  platform(): 'ios' | 'android' {
    return Platform.OS === 'ios' ? 'ios' : 'android';
  },

  async memory(): Promise<NativeMemory | null> {
    if (!bridge) return null;
    try {
      const m = await bridge.memory();
      return {
        totalBytes: Number(m.totalBytes) || 0,
        availableBytes: m.availableBytes === null || m.availableBytes === undefined ? null : Number(m.availableBytes),
        lowMemory: !!m.lowMemory,
        appBytes: m.appBytes === null || m.appBytes === undefined ? null : Number(m.appBytes),
      };
    } catch {
      return null;
    }
  },

  load(modelPath: string, maxNumTokens: number): Promise<NativeLoadResult> {
    if (!bridge) return Promise.reject(new Error('OnDeviceLlm not available'));
    return bridge.load(modelPath, { backend: 'auto', maxNumTokens });
  },

  run(system: string, user: string, schemaJson: string, maxOutputTokens: number): Promise<NativeRunResult> {
    if (!bridge) return Promise.reject(new Error('OnDeviceLlm not available'));
    return bridge.run(system, user, schemaJson, maxOutputTokens);
  },

  async unload(): Promise<void> {
    if (!bridge) return;
    try {
      await bridge.unload();
    } catch {
      // nothing loaded
    }
  },

  sha256File(path: string): Promise<string> {
    if (!bridge) return Promise.reject(new Error('OnDeviceLlm not available'));
    return bridge.sha256File(path);
  },

  /** Debug builds only: a test transcript from note-model-debug.txt in the app's files. */
  async debugTranscript(): Promise<string | null> {
    if (!bridge || !constants().debugBuild) return null;
    try {
      const text = await bridge.debugTranscript();
      return text && text.trim() ? text.trim() : null;
    } catch {
      return null;
    }
  },
};
