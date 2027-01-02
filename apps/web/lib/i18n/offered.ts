// apps/web/lib/i18n/offered.ts
//
// Which languages this server offers to staff: the setting UI_LANGUAGES, read in this one
// place (docs/features/languages, plan D20 and contract.md → Web specifics).
//
// No Next import and no "server-only" here, so the request code (`./server`), the catalog
// route, the organization profile and the tests all ask the same function. Unset, empty or
// "en" means English only: the feature is off and nothing changes anywhere.
import { offeredLanguages, type UiLanguage } from "@firstline/shared/i18n";

/** The languages this server offers, English first. Read when asked (the setting may differ per process). */
export function offeredUiLanguages(): UiLanguage[] {
  return offeredLanguages(process.env.UI_LANGUAGES);
}

/**
 * For the organization profile (GET /api/org/profile), where the phone app learns the list:
 * nothing at all while English is the only language, so the answer is then what it was
 * before this field existed.
 */
export function uiLanguagesProfileField(): { uiLanguages?: UiLanguage[] } {
  const offered = offeredUiLanguages();
  return offered.length > 1 ? { uiLanguages: offered } : {};
}
