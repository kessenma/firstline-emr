// packages/shared/src/messaging/reader.ts
// Who a line made in `messaging/` or `medications/` is written for.
//
// These folders build sentences for both apps ("Sent 22 Dec 2026 · not opened yet",
// "Send on Telegram"). The build-time marker does not reach this package, so each builder
// takes the reader's translator as its last argument. Left out, the builder gives the English
// it always gave: that is what the server, the tests and a caller that has not been changed
// yet get. A screen passes `currentI18n()` of the i18n facade.
//
// Whoever reads, these are never translated or reordered: drug names, doses, units,
// frequencies and reasons as typed, record numbers, links, and the name "Telegram".
import { createI18n, type I18n } from '../i18n';

/** The English every builder gives when no reader is named. */
export const ENGLISH_READER: I18n = createI18n('en');

export interface LineWriter {
  /** A sentence in the reader's language, values filled in. */
  t: I18n['t'];
  plural: I18n['plural'];
  /** False for English. */
  translated: boolean;
}

/**
 * What a builder writes with. The name is the one the text tool knows: it reads
 * `const { t, plural } = i18nFor(…)` and collects the texts given to them.
 */
export function i18nFor(i18n: I18n = ENGLISH_READER): LineWriter {
  return { t: i18n.t, plural: i18n.plural, translated: i18n.lang !== 'en' };
}
