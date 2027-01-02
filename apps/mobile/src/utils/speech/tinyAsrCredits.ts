// apps/mobile/src/utils/speech/tinyAsrCredits.ts
// Credits for TinyASR, the offline speech engine behind dictation on Android (and on iPhone
// with the beta switch): the line under the dictation tip, the line on each language pack, and
// the credits sheet. Strings only, in one place, so the line and the sheet can't drift
// (spike doc docs/features/voice-tinyasr-spike.md, "Credits"; plan D7).
//
// Apache 2.0 (section 4a) and MIT both ask that their licence text goes with copies we hand
// out, and the app binary is one: the sheet shows both texts in full.
// Credits only: no logos, nothing that reads as Telegram or the authors endorsing Firstline.

/** The line under the dictation sheet's privacy tip when TinyASR is the engine. */
export const TINYASR_CREDIT_LINE = 'Speech recognition by TinyASR (Telegram), Apache 2.0';

/** The same credit on a language pack in Model downloads. */
export const TINYASR_PACK_CREDIT = 'TinyASR model by Telegram, Apache 2.0';

/** Words on the control that opens the credits sheet. */
export const TINYASR_CREDITS_OPEN = 'Credits';

export interface SpeechCreditRow {
  /** What it is. */
  part: string;
  /** Whose it is. */
  whose: string;
  licence: string;
  /** Their site, as shown. */
  siteLabel: string;
  siteUrl: string;
  /** Which licence text below applies. */
  licenceText: 'apache' | 'mit' | 'ccby';
}

/** The table on the credits sheet (the spike doc's Credits table, without tinylid: not used). */
export const TINYASR_CREDITS: readonly SpeechCreditRow[] = [
  {
    part: 'tinyasr library and its speech models',
    whose: 'Dmytro Karaush, published by Telegram (TelegramMessenger/TinyASR)',
    licence: 'Apache 2.0',
    siteLabel: 'github.com/dkaraush/tinyasr',
    siteUrl: 'https://github.com/dkaraush/tinyasr',
    licenceText: 'apache',
  },
  {
    part: 'Training data of those models (mostly)',
    whose: 'YODAS v3, ESPnet; Creative Commons YouTube audio',
    licence: 'CC BY 3.0',
    siteLabel: 'huggingface.co/datasets/espnet/yodas3',
    siteUrl: 'https://huggingface.co/datasets/espnet/yodas3',
    licenceText: 'ccby',
  },
  {
    part: 'Silero VAD (finds speech in the audio)',
    whose: 'Silero Team',
    licence: 'MIT',
    siteLabel: 'github.com/snakers4/silero-vad',
    siteUrl: 'https://github.com/snakers4/silero-vad',
    licenceText: 'mit',
  },
];

export const TINYASR_CREDITS_SHEET = {
  title: 'Speech and note sorting credits',
  intro:
    'Dictation on this phone is recognized offline by TinyASR. Its models are downloaded from Hugging Face (TelegramMessenger/TinyASR) and checked before use. Audio never leaves the phone.',
  noEndorsement: 'None of these authors endorse Firstline.',
  licenceHeading: 'Licences',
  linksNote: 'Links open in the browser and need a connection.',
  close: 'Close',
} as const;

/** Silero VAD's licence, as published in its repository. */
export const MIT_LICENCE_SILERO = `MIT License

Copyright (c) 2020-present Silero Team

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

/** The YODAS v3 data licence, by name and link (no licence text has to travel with a model). */
export const CC_BY_NOTE =
  'The training audio is licensed CC BY 3.0 (creativecommons.org/licenses/by/3.0). The models are not the audio; the credit is given as the dataset asks.';

export const CC_BY_URL = 'https://creativecommons.org/licenses/by/3.0/';

/**
 * A licence text as phone paragraphs: the published files are hard-wrapped at ~78 columns,
 * which breaks mid-sentence on a phone. Lines of one paragraph are joined; blank lines between
 * paragraphs stay. The words are unchanged.
 */
export function reflowLicence(text: string): string {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((paragraph) =>
      paragraph
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .join(' '),
    )
    .join('\n\n');
}
