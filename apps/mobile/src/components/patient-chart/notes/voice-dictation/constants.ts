// Voice dictation model configuration.

import {
  KOKORO_SMALL,
  KOKORO_VOICE_AF_HEART,
} from 'react-native-executorch';

// STT: native platform APIs (Apple's recognizer on iOS) or TinyASR (services/SpeechModelService).
// No on-phone language model: dictation gives the transcript only.

// TTS model: Kokoro Small (~50MB duration predictor + synthesizer + voice + phonemizer)
export const TTS_MODEL = KOKORO_SMALL;
export const TTS_VOICE = KOKORO_VOICE_AF_HEART;

// MMKV storage keys for voice dictation model state
export const MMKV_KEYS = {
  TTS_STATUS: 'voice_dictation_tts_status',
  VOICE_SENSITIVITY: 'voice_dictation_sensitivity',
} as const;

// Voice sensitivity types and constants — centralized in @firstline/shared/media
export {
  type VoiceSensitivity,
  SENSITIVITY_LABELS,
  SENSITIVITY_DESCRIPTIONS,
  SENSITIVITY_MULTIPLIERS,
} from '@firstline/shared/media';
