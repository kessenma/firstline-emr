// apps/mobile/src/components/patient-chart/notes/voice-dictation/dictationPrivacy.ts
//
// What the app says about where dictated speech is recognized. Note dictation on iPhone uses
// SFSpeechRecognizer (ios/FajrEMR/NativeSpeechRecognitionModule.swift): on-device when the
// phone supports it, Apple's speech service when it does not. The sentence here and the
// speech permission text in ios/FajrEMR/Info.plist say so; call transcription (SpeechAnalyzer,
// on the phone only) is a different engine and keeps its own sentence in Settings.

export const DICTATION_PRIVACY_TIP =
  "Speech is recognized on this iPhone when it can be. Otherwise iPhone may use Apple's speech service, which needs a connection.";
