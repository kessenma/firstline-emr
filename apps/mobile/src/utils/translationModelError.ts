// apps/mobile/src/utils/translationModelError.ts
//
// What to say when a translation model can't be downloaded. Pure, so it can be tested
// without the file system.
//
// The phone translates on the device with models it downloads from the server's storage.
// The demo server's storage holds none (demo plan F18), and the bare "Download failed with
// status 404" told a visitor nothing. On a demo that one case gets plain words; every
// other failure, and every other server, keeps the message it had.

/** Shown on a demo server whose storage has no translation models. */
export const TRANSLATION_NOT_ON_DEMO_MESSAGE = 'Translation models are not set up on the demo.';

/** The server has no model file to hand out: the address lookup or the storage said 404. */
export class TranslationModelMissingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TranslationModelMissingError';
  }
}

/** The text to keep with the model and show to the person. */
export function translationDownloadErrorMessage(error: unknown, isDemo: boolean): string {
  if (isDemo && error instanceof TranslationModelMissingError) {
    return TRANSLATION_NOT_ON_DEMO_MESSAGE;
  }
  return error instanceof Error ? error.message : 'Unknown error';
}
