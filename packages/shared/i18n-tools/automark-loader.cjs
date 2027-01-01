// packages/shared/i18n-tools/automark-loader.cjs
//
// The build-time marker as a loader for Turbopack and webpack (apps/web/next.config.mjs) and
// rspack (apps/mobile/rspack.config.mjs). It runs before the normal compile and hands on the
// same TypeScript with lookup calls added. The build configs add it only when `UI_LANGUAGES`
// offers a language besides English; with the setting unset this file is never loaded.
//
// Never in jest or `bun test`: tests read the source as written (plan D17).
"use strict";
const { transform, shouldMark } = require("./automark.cjs");

module.exports = function automarkLoader(source) {
  const file = this.resourcePath || "";
  if (typeof source !== "string" || !shouldMark(file) || !/\p{L}/u.test(source)) return source;
  const options = (typeof this.getOptions === "function" ? this.getOptions() : this.query) || {};
  try {
    return transform(source, file, { runtime: options.runtime }).code;
  } catch (error) {
    // A fault in the marker must never stop a build: the file goes on unmarked, in English.
    if (typeof this.emitWarning === "function") {
      this.emitWarning(new Error(`i18n marker left ${file} unmarked: ${error && error.message}`));
    }
    return source;
  }
};
