// The body of POST /api/translate, written once for the web route's tests and both clients.
//
// The phone once sent the target under another name than the route reads; the route then
// asked the translation service for no language at all. Build the body here so the two
// sides cannot name the field differently again.

/** The languages the translation service translates into. */
export const TRANSLATE_TARGET_LANGUAGES = ['English', 'Arabic'] as const;

export type TranslateTargetLanguage = (typeof TRANSLATE_TARGET_LANGUAGES)[number];

export interface TranslateRequestBody {
  /** The text to translate. */
  text: string;
  /** The language to translate into, by its English name. */
  targetLang: TranslateTargetLanguage;
}

export function translateRequestBody(
  text: string,
  targetLang: TranslateTargetLanguage,
): TranslateRequestBody {
  return { text, targetLang };
}
