// apps/mobile/src/utils/onDeviceLlm/noteModelText.ts
// Words for the note model ("Note sorting") in Model downloads, first setup and the dictation's
// Smart tab (board voice-tinyasr Q13, Q17, Q20). Strings only, in one place, so the row, the
// sheet and the docs can't drift. Plain words: this is read by clinicians, not engineers.

import type { ModelAdvice } from './noteModelAdvice';

/** "2.5 GB" (decimal gigabytes, as download sizes are usually given). */
export function gigabytes(bytes: number): string {
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

export const NOTE_MODEL_TEXT = {
  title: 'Note sorting',
  recommended: 'Recommended',
  tooBig: 'Too big for this phone',
  notRecommended: 'Not recommended on this phone',
  what: 'Sorts one dictation into procedure name, diagnosis, notes and plan, on this phone and offline. You check every field before anything is saved.',
  credit: 'Gemma 4 model by Google, Apache 2.0',
  downloaded: 'Downloaded',
  download: 'Download',
  retry: 'Retry',
  cancel: 'Cancel',
  delete: 'Delete',
  tryAnyway: 'Try anyway',
  turnOnAnyway: 'Turn on anyway',
  checking: 'Checking the download…',
  setupRow: 'Note sorting (Gemma 4 E2B)',
  deleteTitle: 'Delete note sorting?',
  deleteBody: 'The Smart tab goes away until you download it again. Your notes stay.',
  memoryWarningTitle: 'This phone may not have enough memory',
  afterStopsTitle: 'The app closed twice while this loaded',
  afterStopsBody:
    'On this phone the app closed twice in a row while note sorting was loading or sorting, probably because memory ran out. You can turn it on again; if it happens again it turns off. Your dictation is kept either way.',
  stoppedOnce:
    'The app closed while note sorting was loading or sorting last time. It now loads only when you tap Sort into fields.',
} as const;

/** "Needs 6 GB of memory; this phone has 8 GB." and friends, for the row. */
export function noteModelRowLine(advice: ModelAdvice): string {
  const need = advice.model.minRamGB;
  switch (advice.tag) {
    case 'recommended':
      return `Made for phones with ${need} GB of memory or more; this phone has ${advice.ramGB} GB. ${gigabytes(advice.model.bytes)} download.`;
    case 'too_big':
      return `Made for phones with ${need} GB of memory or more; this phone has ${advice.ramGB} GB. ${gigabytes(advice.model.bytes)} download.`;
    case 'not_recommended':
      return `The app closed twice in a row while it loaded. ${gigabytes(advice.model.bytes)} download.`;
    default:
      return '';
  }
}

/** The memory warning before "Try anyway" on a phone under the recommended size. */
export function memoryWarningBody(advice: ModelAdvice): string {
  return `Note sorting is made for phones with ${advice.model.minRamGB} GB of memory or more; this phone has ${advice.ramGB} GB. It may be slow here, and the app may close while it loads. Your dictation is kept either way.`;
}

/** When free disk is short. */
export function diskShortLine(advice: ModelAdvice, freeDiskBytes: number | null): string | null {
  if (!advice.diskShortBytes || freeDiskBytes === null) return null;
  return `Needs ${gigabytes(advice.model.bytes + 500_000_000)} free; this phone has ${gigabytes(freeDiskBytes)} free.`;
}

/** A sentence for a failed download or check. */
export function noteModelErrorText(code: string | undefined): string {
  switch (code) {
    case 'CHECKSUM_MISMATCH':
      return 'The download was damaged or changed, so it was deleted. Try again.';
    case 'NO_SPACE':
      return 'Not enough free space on this phone for note sorting.';
    case 'HTTP':
      return "Note sorting couldn't be downloaded. Check the connection and try again.";
    default:
      return "Note sorting couldn't be downloaded. Try again.";
  }
}

/** The Smart tab. */
export const SMART_TEXT = {
  tab: 'Smart',
  heading: 'Describe the procedure freely',
  hint: 'Say the procedure name, diagnosis, notes and plan in one go. The note model sorts them into the fields on this phone; you check them before anything is saved.',
  tapToStart: 'Tap to start recording',
  tapToStop: 'Tap to stop recording',
  transcript: 'Transcript',
  transcriptHint: 'Check and edit it, then sort it into the fields.',
  sort: 'Sort into fields',
  useAsNotes: 'Use as notes',
  loading: 'Loading the note model…',
  loadingFirst: 'The first load on a phone can take a few minutes.',
  sorting: 'Sorting into fields…',
  draftHeading: 'Check the fields',
  draftHint: 'Written by the note model from your dictation. Edit anything that is wrong; nothing is saved until you tap Use these fields.',
  useFields: 'Use these fields',
  useTranscriptInstead: 'Use the transcript as notes instead',
  failed: "The note model couldn't sort this dictation. Your transcript is below; you can use it as notes.",
  tooLong: 'This dictation is too long to sort on the phone. Use it as notes, or dictate the fields in Guided.',
  lowMemory: 'Not enough free memory to load the note model right now. Close other apps and try again, or use the transcript as notes.',
  tryAgain: 'Try again',
  debugTranscript: 'Use test transcript (debug build)',
  noSpeech: 'No speech detected. Try again.',
  fields: {
    procedureName: 'Procedure',
    diagnosis: 'Diagnosis',
    notes: 'Notes',
    plan: 'Plan',
  },
  infoTitle: 'Smart',
  info: 'Record everything in one go; the note model on this phone sorts it into procedure name, diagnosis, notes and plan. You check the fields before they go into the note. Needs Note sorting in Model downloads.',
} as const;

/** "Sorted in 9 s" */
export function sortedIn(ms: number): string {
  return `Sorted in ${Math.max(1, Math.round(ms / 1000))} s on this phone`;
}
