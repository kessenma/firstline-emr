// packages/shared/src/i18n/index.ts
//
// The i18n facade: `@firstline/shared/i18n`. Screens, server code and shared code import
// from here (and `<T>`, `<Clinical>` from `@firstline/shared/i18n/react`). Nothing in this
// entry imports React or any package.
//
// Plan and rules: docs/features/languages/contract.md.
export {
  CONTEXT_MARK,
  FSI,
  LANGUAGE_NAMES,
  LRI,
  PDI,
  SOURCE_LANGUAGE,
  UI_LANGUAGES,
  createI18n,
  currentI18n,
  dirOf,
  formatTagOf,
  getLanguage,
  isRtl,
  isUiLanguage,
  isolate,
  messageKey,
  msg,
  offeredLanguages,
  plural,
  pluralMessage,
  setActiveFormats,
  setActiveI18n,
  setLanguage,
  stripIsolates,
  t,
  uiLanguageOf,
} from "./core";
export type {
  Catalog,
  Direction,
  I18n,
  Message,
  MessageDescriptor,
  MessageOptions,
  MessageValues,
  PluralForms,
  UiLanguage,
} from "./core";
export { clinicalNumber, parseClinicalNumber } from "./numbers";
export type { ClinicalNumberRefusal, ParsedClinicalNumber } from "./numbers";
export { CLOCK_HALVES, MONTHS, clinicalDate, clinicalDateOr, readShownDate } from "./dates";
export type { ClinicalDateStyle, ShownDate } from "./dates";
export { displayNumber } from "./shown";
export {
  ARABIC_MONTH_NAMES,
  ARABIC_MONTH_NAME_SETS,
  DATE_FORMATS,
  DEFAULT_FORMATS,
  NUMBER_FORMATS,
  TIME_FORMATS,
  arabicIndicDigits,
  arabicMonthName,
  formatsOr,
  isArabicMonthNames,
  isDateFormat,
  isDefaultFormats,
  isNumberFormat,
  isTimeFormat,
  shownNumber,
  shownNumbersIn,
} from "./formats";
export type { ArabicMonthNames, DateFormat, DisplayFormats, NumberFormat, TimeFormat } from "./formats";
export {
  DATE_FORMAT_LABELS,
  FORMAT_EXAMPLE_MOMENT,
  FORMAT_EXAMPLE_NUMBER,
  NUMBER_FORMAT_LABELS,
  TIME_FORMAT_LABELS,
} from "./formatLabels";
export { PLURAL_CATEGORIES, pluralCategory } from "./pluralRules";
export type { PluralCategory } from "./pluralRules";
export { hasIcuChoice, parseMessage, placeholdersOf, plainPlaceholdersOf } from "./engine";
export type { MessagePart } from "./engine";
