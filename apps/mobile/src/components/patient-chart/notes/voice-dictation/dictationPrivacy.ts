// apps/mobile/src/components/patient-chart/notes/voice-dictation/dictationPrivacy.ts
//
// What the app says about where dictated speech is recognized. Note dictation on iPhone uses
// SFSpeechRecognizer (ios/FajrEMR/NativeSpeechRecognitionModule.swift): on-device when the
// phone supports it, Apple's speech service when it does not. The sentence here and the
// speech permission text in ios/FajrEMR/Info.plist say so; call transcription (SpeechAnalyzer,
// on the phone only) is a different engine and keeps its own sentence in Settings.

export const DICTATION_PRIVACY_TIP =
  "Speech is recognized on this iPhone when it can be. Otherwise iPhone may use Apple's speech service, which needs a connection.";

/**
 * The tip when TinyASR hears the dictation (Android always; iPhone with the beta switch): the
 * downloaded speech pack runs on the phone and the audio is not sent (plan, Admin and user
 * experience). Native code: NativeTinyAsr.mm, TinyAsrModule.kt.
 */
export const DICTATION_PRIVACY_TIP_TINYASR =
  'Speech is recognized on this phone by the downloaded speech pack. The audio is not sent anywhere.';

/** The tip for the engine that will hear the dictation. */
export function dictationPrivacyTip(engine: 'apple' | 'tinyasr' | null): string {
  return engine === 'tinyasr' ? DICTATION_PRIVACY_TIP_TINYASR : DICTATION_PRIVACY_TIP;
}
