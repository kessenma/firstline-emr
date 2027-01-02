// apps/mobile/src/utils/onDeviceLlm/noteModelCredits.ts
// Credits for the on-phone note model ("Note sorting") and its runtime, shown on the same credits
// sheet as TinyASR's (components/speech/SpeechCreditsSheet.tsx), next to them. Same pattern as
// utils/speech/tinyAsrCredits.ts: Apache 2.0 asks that its text goes with copies we hand out
// (LiteRT-LM is in the app binary; the model is downloaded). The sheet already shows the full
// Apache 2.0 text. Credits only: nothing that reads as Google endorsing Firstline.

import type { SpeechCreditRow } from '../speech/tinyAsrCredits';

export const NOTE_MODEL_CREDITS_HEADING = 'Note sorting';

export const NOTE_MODEL_CREDITS_INTRO =
  'When downloaded, note sorting runs on this phone with Gemma 4 E2B, downloaded from Hugging Face (litert-community/gemma-4-E2B-it-litert-lm) and checked before use, through the LiteRT-LM runtime. The dictation never leaves the phone. Google does not endorse Firstline.';

export const NOTE_MODEL_CREDITS: readonly SpeechCreditRow[] = [
  {
    part: 'Gemma 4 E2B (the note model, LiteRT-LM file)',
    whose: 'Google',
    licence: 'Apache 2.0',
    siteLabel: 'huggingface.co/litert-community/gemma-4-E2B-it-litert-lm',
    siteUrl: 'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm',
    licenceText: 'apache',
  },
  {
    part: 'LiteRT-LM (runs the model on the phone)',
    whose: 'Google',
    licence: 'Apache 2.0',
    siteLabel: 'github.com/google-ai-edge/LiteRT-LM',
    siteUrl: 'https://github.com/google-ai-edge/LiteRT-LM',
    licenceText: 'apache',
  },
];
