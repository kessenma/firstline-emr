// apps/mobile/src/utils/speech/speechPackFiles.ts
// Pure helpers for TinyASR speech packs on the phone (docs/features/voice-tinyasr-plan.md D4):
// file names on disk, what still has to be fetched, progress across files, and the words shown
// for a failed download. The pack table itself is @firstline/shared/media speechModels.ts.

import {
  TINYASR_VAD,
  speechPackFor,
  type SpeechModelFile,
  type SpeechPack,
} from '@firstline/shared/media';

/** Folder under the app's documents directory. Only names are stored, never full paths. */
export const SPEECH_MODELS_DIR = 'speech-models';

/** The dictation language until Phase 2 adds a per-user choice. */
export const DICTATION_LANGUAGE = 'en';

/** The pack dictation needs today. */
export function dictationPack(language: string = DICTATION_LANGUAGE): SpeechPack | null {
  return speechPackFor(language);
}

/** The unpacked file's name (`en-es-it-pt.tzf`, `silero_vad.onnx`). */
export function unpackedName(file: SpeechModelFile): string {
  return file.file.replace(/\.gz$/, '');
}

/** What still has to be downloaded for a pack, VAD first (every pack needs it). */
export function speechFilesToFetch(
  pack: SpeechPack,
  have: { pack: boolean; vad: boolean },
): SpeechModelFile[] {
  const files: SpeechModelFile[] = [];
  if (!have.vad) files.push(TINYASR_VAD);
  if (!have.pack) files.push(pack);
  return files;
}

/** 0-1 across several files: bytes of finished files plus bytes of the current one. */
export function combinedProgress(doneBytes: number, currentBytes: number, totalBytes: number): number {
  if (totalBytes <= 0) return 0;
  return Math.max(0, Math.min(1, (doneBytes + currentBytes) / totalBytes));
}

/** `32 MB` (decimal megabytes, as download sizes are usually given). */
export function formatMegabytes(bytes: number): string {
  return `${Math.round(bytes / 1_000_000)} MB`;
}

/** The size the user is told before downloading a pack (with the VAD when it comes along). */
export function packDownloadBytes(pack: SpeechPack, vadReady: boolean): number {
  return pack.bytes + (vadReady ? 0 : TINYASR_VAD.bytes);
}

/** A sentence for a failed download or check, from the native error code. */
export function speechDownloadErrorText(code: string | undefined, fallback?: string): string {
  switch (code) {
    case 'CHECKSUM_MISMATCH':
      return 'The download was damaged or changed, so it was deleted. Try again.';
    case 'NO_SPACE':
      return 'Not enough free space on this phone for the speech pack.';
    case 'HTTP':
      return "The speech pack couldn't be downloaded. Check the connection and try again.";
    case 'UNPACK_FAILED':
      return "The speech pack couldn't be unpacked. Free some space and try again.";
    case 'CANCELLED':
      return 'Download cancelled.';
    default:
      return fallback || "The speech pack couldn't be downloaded. Try again.";
  }
}

/** The note shown where dictation would start but the pack is not on the phone yet. */
export function missingPackNote(pack: SpeechPack, vadReady: boolean): string {
  return `Dictation needs the ${pack.label} speech pack (${formatMegabytes(
    packDownloadBytes(pack, vadReady),
  )}) on this phone. Download it in Model downloads, best on Wi-Fi.`;
}
