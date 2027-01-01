// packages/shared/i18n-tools/setting.cjs
//
// The `UI_LANGUAGES` setting, for the build configs (plain JavaScript, loaded before any
// TypeScript can be). The same rule as `offeredLanguages()` in packages/shared/src/i18n/core.ts;
// a test holds the two equal.
//
// Unset or empty means every language (on by default, staff-side-to-main.md). "en" means
// English only: the build-time marker does not run and the build has no languages (D20).
"use strict";

const KNOWN = ["en", "ar", "de"];

/** The languages a setting value offers: English first, then the known codes it lists. */
function offeredLanguages(setting) {
  if (String(setting == null ? "" : setting).trim() === "") return KNOWN.slice();
  const out = ["en"];
  for (const raw of String(setting == null ? "" : setting).split(/[\s,;]+/)) {
    const code = raw.trim().toLowerCase();
    if (KNOWN.includes(code) && !out.includes(code)) out.push(code);
  }
  return out;
}

/** True when the setting offers a language besides English. */
function markerOn(setting) {
  return offeredLanguages(setting).length > 1;
}

module.exports = { offeredLanguages, markerOn };
