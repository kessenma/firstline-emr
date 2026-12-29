// apps/mobile/src/native/speechEngines.ts
// The one contract dictation speaks (plan D1, finding P3), and its engines. The hooks ask
// `pickEngine` (utils/speech/pickEngine.ts) which one to use and talk to it through this
// interface only, so the dictation views never know which engine heard them.

import { SpeechRecognition, type SpeechRecognitionEvents } from './NativeSpeechRecognition';
import { TinyAsr } from './NativeTinyAsr';
import { speechPackFor } from '@firstline/shared/media';
import { SpeechModelService } from '../services/SpeechModelService';
import { DICTATION_LANGUAGE, missingPackNote } from '../utils/speech/speechPackFiles';
import type { SpeechEngineId } from '../utils/speech/pickEngine';

export type { SpeechEngineId } from '../utils/speech/pickEngine';
export { pickEngine, appleKnowsLanguage } from '../utils/speech/pickEngine';

export type SpeechEngineEvents = SpeechRecognitionEvents;

export interface SpeechStartOptions {
  /** ISO 639-1 (`en`) or BCP-47 (`en-US`). */
  language: string;
  /** Words to listen out for (hotwords), short lists only (plan D5). */
  contextualStrings: string[];
}

export interface SpeechEngine {
  id: SpeechEngineId;
  /** The native module is in this build (no promise, no native call). */
  isModuleAvailable(): boolean;
  /** The engine can run now (Apple: recognizer available; TinyASR: library loads). */
  isAvailable(): Promise<boolean>;
  /** Mic (and, for Apple, speech) permission: `authorized`, `mic_denied`, `denied`, ... */
  requestPermission(): Promise<string>;
  startListening(options: SpeechStartOptions): Promise<void>;
  /** Stops and returns the final transcript. */
  stopListening(): Promise<string>;
  cancelListening(): Promise<void>;
  addListener<K extends keyof SpeechEngineEvents>(
    event: K,
    callback: (data: SpeechEngineEvents[K]) => void,
  ): { remove(): void };
}

/** BCP-47 tag Apple's recognizer wants for a dictation language. */
function appleLocale(language: string): string {
  if (language.includes('-')) return language;
  return language.toLowerCase() === 'en' ? 'en-US' : language;
}

export const appleSpeechEngine: SpeechEngine = {
  id: 'apple',
  isModuleAvailable: () => SpeechRecognition.isModuleAvailable(),
  isAvailable: () => SpeechRecognition.isAvailable(),
  requestPermission: () => SpeechRecognition.requestPermission(),
  startListening: (options) =>
    SpeechRecognition.startListening({
      onDevice: true,
      locale: appleLocale(options.language),
      contextualStrings: options.contextualStrings,
    }),
  stopListening: () => SpeechRecognition.stopListening(),
  cancelListening: () => SpeechRecognition.cancelListening(),
  addListener: (event, callback) => SpeechRecognition.addListener(event, callback),
};

/** Error thrown by the tinyasr engine when the language's pack is not on the phone yet. */
export class SpeechPackMissingError extends Error {
  code = 'NO_MODEL';
}

export const tinyAsrSpeechEngine: SpeechEngine = {
  id: 'tinyasr',
  isModuleAvailable: () => TinyAsr.isModuleAvailable(),
  isAvailable: async () => {
    const pack = speechPackFor(DICTATION_LANGUAGE);
    if (!pack || !(await TinyAsr.isAvailable())) return false;
    return SpeechModelService.isReady(pack);
  },
  requestPermission: () => TinyAsr.requestPermission(),
  startListening: async (options) => {
    const pack = speechPackFor(options.language);
    if (!pack || !(await SpeechModelService.isReady(pack))) {
      const state = pack ? SpeechModelService.getState(pack.id) : null;
      throw new SpeechPackMissingError(
        pack ? missingPackNote(pack, !!state?.vadReady) : 'No speech pack for this language.',
      );
    }
    const { modelPath, vadPath } = SpeechModelService.paths(pack);
    return TinyAsr.startListening({
      language: options.language.split('-')[0],
      modelPath,
      vadPath,
      contextualStrings: options.contextualStrings,
    });
  },
  stopListening: () => TinyAsr.stopListening(),
  cancelListening: () => TinyAsr.cancelListening(),
  addListener: (event, callback) => TinyAsr.addListener(event, callback),
};

export const speechEngines: Partial<Record<SpeechEngineId, SpeechEngine>> = {
  apple: appleSpeechEngine,
  tinyasr: tinyAsrSpeechEngine,
};
