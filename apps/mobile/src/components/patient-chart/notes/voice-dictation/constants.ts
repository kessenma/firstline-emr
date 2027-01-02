// Voice dictation model configuration.

import {
  KOKORO_SMALL,
  KOKORO_VOICE_AF_HEART,
} from 'react-native-executorch';

// STT: native platform APIs (Apple's recognizer on iOS) or TinyASR (services/SpeechModelService).
// Note sorting (the Smart tab) uses the optional on-phone note model, Gemma 4 E2B on LiteRT-LM
// (services/onDeviceLlm); everything else gives the transcript only. Proofreading stays off.

// TTS model: Kokoro Small (~50MB duration predictor + synthesizer + voice + phonemizer)
export const TTS_MODEL = KOKORO_SMALL;
export const TTS_VOICE = KOKORO_VOICE_AF_HEART;

// JSON schema for sorting one dictation into the note's fields (the Smart tab). The runtime also
// forces it (LiteRT-LM constrained decoding).
export const PROCEDURE_NOTE_SCHEMA = {
  type: 'object',
  properties: {
    procedureName: { type: 'string', description: 'Name of the surgical procedure performed' },
    diagnosis: { type: 'string', description: 'Primary diagnosis or indication for the procedure' },
    notes: { type: 'string', description: 'Detailed procedure notes including technique, findings, and complications' },
    plan: { type: 'string', description: 'Post-operative plan including follow-up, medications, and activity restrictions' },
  },
  required: ['procedureName', 'diagnosis', 'notes', 'plan'],
};

// Prompt for sorting a dictation into fields. The last two sentences keep the answer in the
// transcript's language and the drug names, doses and numbers as dictated (measured with Gemma 4
// E2B on 54 notes in 9 languages: answers in the transcript's language 72 % -> 100 %, drug names
// garbled 4 -> 0; spikes/tinyasr-voice/research/note-llms.md).
export const EXTRACTION_SYSTEM_PROMPT =
  'You are a medical scribe assistant. Extract structured information from a surgeon\'s dictated procedure notes. Be concise and use medical terminology appropriately. Only include information explicitly stated in the transcript. ' +
  'Write every field in the same language as the transcript. Copy drug names, doses and numbers exactly as dictated.';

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
