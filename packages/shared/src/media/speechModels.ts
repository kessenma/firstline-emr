// packages/shared/src/media/speechModels.ts
// The TinyASR speech packs the phones download for dictation (docs/features/voice-tinyasr-plan.md
// D4): one pack per language group, pinned by Hugging Face revision and SHA-256. Pure data.
//
// A phone never loads a pack whose SHA-256 differs from the one here. The revision and the
// library commit in apps/mobile/scripts/build-tinyasr.sh move together: the library reads model
// files of its own version. Credits for the models: apps/mobile/src/utils/speech/tinyAsrCredits.ts
// and the docs' Sources and credits page.

/** Where the packs are published. */
export const TINYASR_HF_REPO = 'TelegramMessenger/TinyASR';

/** The Hugging Face revision every pack and the VAD are pinned to (2026-12-29). */
export const TINYASR_HF_REVISION = '0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239';

/** One downloadable file: the gzipped model, as published. */
export interface SpeechModelFile {
  /** File name under `models/` in the repository (gzipped). */
  file: string;
  /** Size of the gzipped file in bytes. */
  bytes: number;
  /** SHA-256 of the gzipped file (the Hugging Face LFS oid). */
  sha256: string;
}

/** A language pack: one recognizer model for a group of languages. */
export interface SpeechPack extends SpeechModelFile {
  /** Stable id, the file name without `.tzf.gz`. */
  id: string;
  /** Plain name shown in Model downloads. */
  label: string;
  /** The app's language codes this pack recognizes (ISO 639-1). */
  languages: readonly SpeechLanguageCode[];
}

/** Languages the phone can dictate in with TinyASR (the patient languages, plus German). */
export type SpeechLanguageCode = 'en' | 'es' | 'ar' | 'fa' | 'tr' | 'ur' | 'de' | 'fr';

/** Silero VAD (finds speech in the audio). Every pack needs it; it comes with the first one. */
export const TINYASR_VAD: SpeechModelFile = {
  file: 'silero_vad.onnx.gz',
  bytes: 1936861,
  sha256: '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
};

export const TINYASR_PACKS: readonly SpeechPack[] = [
  {
    id: 'en-es-it-pt',
    label: 'English and Spanish',
    languages: ['en', 'es'],
    file: 'en-es-it-pt.tzf.gz',
    bytes: 32201841,
    sha256: '7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20',
  },
  {
    id: 'ar',
    label: 'Arabic',
    languages: ['ar'],
    file: 'ar.tzf.gz',
    bytes: 31288180,
    sha256: 'ab77dcb6a17fd2b4b0d0ecf1534f6b1147ab28dbabcd6e5a4c4340bdd5eeb4e3',
  },
  {
    id: 'fa',
    label: 'Farsi',
    languages: ['fa'],
    file: 'fa.tzf.gz',
    bytes: 35815690,
    sha256: '88dce8f9af55e337f325834222808017fe5764a35e5a8ac52375b4779808e71f',
  },
  {
    id: 'tr-az',
    label: 'Turkish',
    languages: ['tr'],
    file: 'tr-az.tzf.gz',
    bytes: 31313496,
    sha256: '8c24de3262e4615cb0734a32be7ebf9e48eaddf60d9a9bfd4f95d16bb0691a78',
  },
  {
    id: 'hi-mr-ur',
    label: 'Urdu',
    languages: ['ur'],
    file: 'hi-mr-ur.tzf.gz',
    bytes: 31845582,
    sha256: 'e3e961db0dfb0fc7508b70015280a1e7aae97d5a458840ca08b7d475e59a94ed',
  },
  {
    id: 'fr-de',
    label: 'French and German',
    languages: ['fr', 'de'],
    file: 'fr-de.tzf.gz',
    bytes: 32274593,
    sha256: 'bad824503ae2250abab9004e36e863746e540209e01200a2294314e185a6b226',
  },
];

/**
 * Patient languages no offline speech engine knows (plan D8): no mic button, and this
 * sentence instead. Keyed by ISO 639-1 code.
 */
export const SPEECH_UNSUPPORTED_LANGUAGES: Readonly<Record<string, string>> = {
  ps: "Voice notes aren't available in Pashto yet: no offline speech engine knows it.",
};

/** The download address of a file at the pinned revision. */
export function speechModelUrl(file: SpeechModelFile): string {
  return `https://huggingface.co/${TINYASR_HF_REPO}/resolve/${TINYASR_HF_REVISION}/models/${file.file}`;
}

/** The pack that recognizes a language (ISO 639-1, any case; `en-US` reads as `en`), or null. */
export function speechPackFor(language: string | null | undefined): SpeechPack | null {
  if (!language) return null;
  const code = language.toLowerCase().split(/[-_]/)[0];
  return TINYASR_PACKS.find((pack) => (pack.languages as readonly string[]).includes(code)) ?? null;
}

/** The pack with this id, or null. */
export function speechPackById(id: string): SpeechPack | null {
  return TINYASR_PACKS.find((pack) => pack.id === id) ?? null;
}

/**
 * Free space a pack's download needs: the gzipped file, the unpacked model (about 1.2x) and
 * room to spare, so about three times the gzipped size (plan edge cases).
 */
export function speechPackSpaceNeeded(pack: SpeechModelFile, withVad: boolean): number {
  return 3 * (pack.bytes + (withVad ? TINYASR_VAD.bytes : 0));
}
