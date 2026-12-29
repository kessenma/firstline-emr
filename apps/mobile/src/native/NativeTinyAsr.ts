// apps/mobile/src/native/NativeTinyAsr.ts
// TypeScript wrapper for the NativeTinyAsr native module: offline dictation with TinyASR
// (ios/FajrEMR/NativeTinyAsr.mm, android/.../TinyAsrModule.kt). Same events as
// NativeSpeechRecognition; plan docs/features/voice-tinyasr-plan.md.

import { NativeEventEmitter, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import type { SpeechRecognitionEvents } from './NativeSpeechRecognition';

interface TinyAsrBridge {
  isAvailable(): Promise<boolean>;
  requestPermission(): Promise<string>;
  prepareModel(gzPath: string, sha256: string, outPath: string): Promise<string>;
  releaseModel(): Promise<void>;
  startListening(options: {
    language: string;
    modelPath: string;
    vadPath: string;
    contextualStrings: string[];
  }): Promise<void>;
  stopListening(): Promise<string>;
  cancelListening(): Promise<void>;
}

const NativeBridge = NativeModules.NativeTinyAsr as TinyAsrBridge | undefined;

class NativeTinyAsrService {
  private emitter: NativeEventEmitter | null = null;

  private getEmitter(): NativeEventEmitter {
    if (!this.emitter) this.emitter = new NativeEventEmitter(NativeModules.NativeTinyAsr);
    return this.emitter;
  }

  /** The module is in this build (iOS and Android). */
  isModuleAvailable(): boolean {
    return !!NativeBridge;
  }

  async isAvailable(): Promise<boolean> {
    if (!NativeBridge) return false;
    try {
      return await NativeBridge.isAvailable();
    } catch {
      return false;
    }
  }

  async requestPermission(): Promise<string> {
    if (!NativeBridge) return 'unavailable';
    if (Platform.OS === 'android') {
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      if (result !== PermissionsAndroid.RESULTS.GRANTED) return 'mic_denied';
    }
    return NativeBridge.requestPermission();
  }

  async prepareModel(gzPath: string, sha256: string, outPath: string): Promise<string> {
    if (!NativeBridge) throw new Error('NativeTinyAsr not available');
    return NativeBridge.prepareModel(gzPath, sha256, outPath);
  }

  async releaseModel(): Promise<void> {
    if (!NativeBridge) return;
    try {
      await NativeBridge.releaseModel();
    } catch {
      // nothing loaded
    }
  }

  async startListening(options: {
    language: string;
    modelPath: string;
    vadPath: string;
    contextualStrings: string[];
  }): Promise<void> {
    if (!NativeBridge) throw new Error('NativeTinyAsr not available');
    return NativeBridge.startListening(options);
  }

  async stopListening(): Promise<string> {
    if (!NativeBridge) throw new Error('NativeTinyAsr not available');
    return NativeBridge.stopListening();
  }

  async cancelListening(): Promise<void> {
    if (!NativeBridge) return;
    try {
      await NativeBridge.cancelListening();
    } catch {
      // Ignore cancel errors
    }
  }

  addListener<K extends keyof SpeechRecognitionEvents>(
    event: K,
    callback: (data: SpeechRecognitionEvents[K]) => void,
  ) {
    return this.getEmitter().addListener(event, callback);
  }
}

export const TinyAsr = new NativeTinyAsrService();
