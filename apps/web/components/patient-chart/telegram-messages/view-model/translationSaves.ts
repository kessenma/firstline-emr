// apps/web/components/patient-chart/telegram-messages/view-model/translationSaves.ts
//
// Which translations the chat's "Translate" button saves (PATCH update-translations).
//
// The button sets every translatable message to translated and shown, including ones translated
// before. It used to send all of them each time; once the route wrote message rows that phones
// sync, every click rewrote every row and every phone downloaded them again. Only a translation
// that is new, or whose text or marks the click changed, is sent now.
//
// Pure. Tested in translationSaves.test.ts.

import type { TelegramMessage } from "./types";

export interface TranslationSave {
  id: string;
  translatedText: string;
  isTranslated: boolean;
  showTranslated: boolean;
}

/**
 * The translations to save after a click: messages of `after` that hold a translation and
 * whose text or marks differ from the same message in `before` (or that `before` lacks).
 */
export function translationsToSave(
  before: ReadonlyArray<TelegramMessage>,
  after: ReadonlyArray<TelegramMessage>,
): TranslationSave[] {
  const was = new Map(before.map((m) => [m._id, m]));
  return after.flatMap((msg) => {
    if (!msg.isTranslated || !msg.translatedText) return [];
    const save: TranslationSave = {
      id: msg._id,
      translatedText: msg.translatedText,
      isTranslated: true,
      showTranslated: Boolean(msg.showTranslated),
    };
    const old = was.get(msg._id);
    const unchanged =
      old !== undefined &&
      old.translatedText === save.translatedText &&
      Boolean(old.isTranslated) === save.isTranslated &&
      Boolean(old.showTranslated) === save.showTranslated;
    return unchanged ? [] : [save];
  });
}
