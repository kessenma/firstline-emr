// apps/mobile/src/i18n/buildLanguages.ts
//
// The languages this build was made for (docs/features/languages, contract.md → Phone
// specifics → Builds).
//
// When the JS bundle is made, `apps/mobile/rspack.config.mjs` writes one constant into it:
// the languages `UI_LANGUAGES` named at that moment, as text ("en,ar,de"), or "en" when the
// setting was unset. The app can then tell which of the languages a server offers it was
// built for. A build made with `en,de` never offers Arabic, whatever a server says.
//
// The bundler replaces the name below by the text itself. Where no bundler ran (every test)
// the name does not exist, and the build says nothing.
import { offeredLanguages, type UiLanguage } from '@firstline/shared/i18n';

declare const __FIRSTLINE_UI_LANGUAGES__: string | undefined;

/**
 * The build's own languages, English first; null when the build was not told (tests, or a
 * bundle made without the constant). Codes this app does not know are dropped.
 */
export function buildLanguages(): UiLanguage[] | null {
  if (typeof __FIRSTLINE_UI_LANGUAGES__ !== 'string') return null;
  return offeredLanguages(__FIRSTLINE_UI_LANGUAGES__);
}
