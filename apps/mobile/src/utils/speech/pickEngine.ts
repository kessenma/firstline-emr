// apps/mobile/src/utils/speech/pickEngine.ts
// Which speech engine recognizes a dictation (docs/features/voice-tinyasr-plan.md D1). Pure: the
// hooks hand in what they know, and nothing else in the app decides between engines.
//
//   apple   - SFSpeechRecognizer (iPhone): on the phone when it can, Apple's servers when not
//   tinyasr - TinyASR, offline, from a downloaded language pack (Android always; iPhone with the
//             per-user beta switch, D6, or where Apple can't do the language)
//   null    - no engine: no mic button, or the one sentence of plan D8

import { speechPackFor } from '@firstline/shared/media';

export type SpeechEngineId = 'apple' | 'tinyasr';

export interface PickEngineInput {
  /** `Platform.OS`. */
  platform: string;
  /** The dictation language, ISO 639-1 (`en`) or BCP-47 (`en-US`). */
  language: string;
  /** Whether the TinyASR native module is in this build and loads on this phone (plan P5). */
  tinyAsrAvailable: boolean;
  /** Whether Apple's recognizer is in this build (iPhone only). */
  appleAvailable: boolean;
  /** Whether Apple knows the language at all (on the phone or on its servers). */
  appleHasLanguage: boolean;
  /** Whether Apple recognizes the language on this phone, without its servers. */
  appleOnDevice: boolean;
  /** Profile -> Voice dictation -> "Use TinyASR for dictation (beta)" (iPhone, D6). */
  userPrefersTinyAsr: boolean;
  /** Admin switch "Never send dictation to Apple's servers" (Phase 3; false until then). */
  orgForbidsAppleServers: boolean;
}

export function pickEngine(input: PickEngineInput): SpeechEngineId | null {
  const hasPack = input.tinyAsrAvailable && speechPackFor(input.language) !== null;

  if (input.platform !== 'ios') {
    return hasPack ? 'tinyasr' : null;
  }

  if (input.userPrefersTinyAsr && hasPack) return 'tinyasr';
  if (!input.appleAvailable || !input.appleHasLanguage) return hasPack ? 'tinyasr' : null;
  if (input.appleOnDevice) return 'apple';
  if (input.orgForbidsAppleServers) return hasPack ? 'tinyasr' : null;
  return 'apple';
}

/** The languages Apple's recognizer is asked for today (Phase 2 asks the phone instead). */
export function appleKnowsLanguage(language: string): boolean {
  return language.toLowerCase().split(/[-_]/)[0] === 'en';
}
